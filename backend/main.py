import os
import sys
import time
import queue
import json
import threading
import asyncio

# Add workspace directory to python path for module package resolution
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from typing import Optional

from backend.database import (
    get_profile, update_profile, get_preferences, save_preference, delete_preference, get_applications,
    get_chat_history, save_chat_message, clear_chat_history
)
from backend.resume_parser import parse_resume
from backend.agent import AgentState, browser_session

# Ensure static directories exist
STATIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
RESUMES_DIR = os.path.join(STATIC_DIR, "resumes")
SCREENSHOTS_DIR = os.path.join(STATIC_DIR, "screenshots")
os.makedirs(RESUMES_DIR, exist_ok=True)
os.makedirs(SCREENSHOTS_DIR, exist_ok=True)

app = FastAPI(title="ApplyPilot AI Backend")

# Enable CORS for frontend development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve static files for screenshots and resumes
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

# ----------------- AGENT RUNNER THREAD-SAFE ORCHESTRATION -----------------

class AgentRunner:
    def __init__(self):
        self.state: Optional[AgentState] = None
        self.thread: Optional[threading.Thread] = None
        self.log_queue = queue.Queue()
        self.logs = []
        self.active = False
        
    def add_log(self, text: str, screenshot: Optional[str] = None, pending_question: Optional[dict] = None, status: str = "running"):
        # Format screenshot path relative to server URL
        screenshot_url = None
        if screenshot:
            screenshot_url = f"/static/screenshots/{os.path.basename(screenshot)}"
            
        event = {
            "time": time.time(),
            "text": text,
            "screenshot": screenshot_url,
            "pending_question": pending_question,
            "status": status,
            "job_index": self.state.get("current_job_index", 0) if self.state else 0,
            "total_jobs": len(self.state.get("jobs") or []) if self.state else 0
        }
        self.log_queue.put(event)
        self.logs.append(event)
        
    def start(self, query: str):
        self.stop()
        self.logs = []
        
        self.active = True
        profile = get_profile()
        preferences = get_preferences()
        
        self.state = {
            "query": query,
            "jobs": [],
            "current_job_index": 0,
            "profile": profile,
            "preferences": preferences,
            "current_step": "init",
            "logs": [],
            "screenshot_path": None,
            "pending_question": None,
            "user_response": None,
            "status": "running"
        }
        
        # Clear log queue
        while not self.log_queue.empty():
            try:
                self.log_queue.get_nowait()
            except queue.Empty:
                break
                
        self.thread = threading.Thread(target=self._run_loop)
        self.thread.daemon = True
        self.thread.start()
        
    def stop(self):
        self.active = False
        if self.state:
            self.state["status"] = "completed"
        browser_session.stop()
        
    def _run_loop(self):
        from backend.agent import search_node, match_node, fill_form_node, submit_node
        
        self.add_log("Initializing ApplyPilot autonomous job agent...")
        
        try:
            # 1. Search Node
            self.state = search_node(self.state)
            self.add_log(f"Found {len(self.state['jobs'])} matching job postings.", status=self.state["status"])
            
            if not self.state["jobs"]:
                self.state["status"] = "completed"
                self.add_log("No jobs found matching your query.", status="completed")
                return
                
            # 2. Main loop through jobs
            while self.active and self.state["current_job_index"] < len(self.state["jobs"]):
                # Reset status for new job
                self.state["status"] = "running"
                
                # Match Node (Opens browser and goes to page)
                self.state = match_node(self.state)
                for log in self.state["logs"]:
                    self.add_log(log, screenshot=self.state["screenshot_path"], status=self.state["status"])
                self.state["logs"] = []
                
                if self.state["status"] == "failed":
                    self.add_log("Agent stopped due to configuration error.", status="failed")
                    break
                    
                if self.state["status"] == "completed": # No more jobs
                    break
                    
                # 3. Fill Form Node loop
                while self.active:
                    self.state = fill_form_node(self.state)
                    for log in self.state["logs"]:
                        self.add_log(log, screenshot=self.state["screenshot_path"], pending_question=self.state["pending_question"], status=self.state["status"])
                    self.state["logs"] = []
                    
                    if self.state["status"] == "paused":
                        # Block thread execution until user submits response (status changes back to running)
                        while self.active and self.state["status"] == "paused":
                            time.sleep(0.5)
                        if not self.active:
                            break
                        # Loop back to fill the field with the new answer
                        continue
                    elif self.state["current_step"] == "fill_form":
                        # Loop back to fill_form for multi-step navigation
                        continue
                    else:
                        break
                        
                if not self.active:
                    break
                    
                # 4. Submit application
                self.state = submit_node(self.state)
                for log in self.state["logs"]:
                    self.add_log(log, screenshot=self.state["screenshot_path"], status=self.state["status"])
                self.state["logs"] = []
                
            # Completed all jobs
            self.state["status"] = "completed"
            self.add_log("ApplyPilot AI finished job search and applications!", status="completed")
            
        except Exception as e:
            err_msg = str(e).lower()
            if "target closed" in err_msg or "closed" in err_msg or "connection closed" in err_msg:
                self.add_log("Browser window was closed. Stopping automation agent session.", status="completed")
            else:
                import traceback
                tb = traceback.format_exc()
                print(f"Error in runner thread: {tb}")
                self.add_log(f"Critical agent error: {e}", status="failed")
        finally:
            self.active = False
            browser_session.stop()

runner = AgentRunner()

# ----------------- ENDPOINTS -----------------

class QueryPayload(BaseModel):
    query: str

class ResponsePayload(BaseModel):
    answer: str

@app.get("/api/profile")
def api_get_profile():
    return get_profile()

@app.post("/api/profile")
async def api_update_profile(
    name: str = Form(...),
    email: str = Form(...),
    phone: str = Form(...),
    github: str = Form(...),
    linkedin: str = Form(...),
    location: str = Form(...),
    resume: Optional[UploadFile] = File(None)
):
    resume_path = None
    if resume:
        # Save resume file
        file_ext = os.path.splitext(resume.filename)[1]
        save_name = f"resume_{int(time.time())}{file_ext}"
        dest_path = os.path.join(RESUMES_DIR, save_name)
        
        with open(dest_path, "wb") as f:
            f.write(await resume.read())
            
        resume_path = dest_path
        
    # Save to SQLite
    profile = update_profile(name, email, phone, github, linkedin, location, resume_path)
    
    # If a new resume was uploaded, parse it and extract details/skills via LLM
    if resume_path:
        parsed_data = parse_resume(resume_path)
        if parsed_data:
            # Auto-save extracted skills as preferences
            skills_str = ", ".join(parsed_data.get("skills", []))
            save_preference("skills", skills_str)
            
            # Merge parsed fields if empty in profile
            updated_name = name or parsed_data.get("name", "")
            updated_email = email or parsed_data.get("email", "")
            updated_phone = phone or parsed_data.get("phone", "")
            updated_location = location or parsed_data.get("location", "")
            
            profile = update_profile(
                updated_name, updated_email, updated_phone, 
                github, linkedin, updated_location, resume_path
            )
            
    return profile

@app.get("/api/preferences")
def api_get_preferences():
    return get_preferences()

@app.post("/api/preferences")
def api_save_preference(payload: dict):
    for k, v in payload.items():
        save_preference(k, v)
    return get_preferences()

@app.delete("/api/preferences/{key}")
def api_delete_preference(key: str):
    delete_preference(key)
    return get_preferences()

@app.get("/api/applications")
def api_get_applications():
    return get_applications()

@app.get("/api/chat/history")
def api_get_chat_history():
    return get_chat_history()

@app.delete("/api/chat/history")
def api_clear_chat_history():
    clear_chat_history()
    return get_chat_history()

@app.post("/api/agent/start")
def api_start_agent(payload: QueryPayload):
    profile = get_profile()
    if not profile.get("resume_path"):
        raise HTTPException(status_code=400, detail="Please upload a resume first.")
        
    runner.start(payload.query)
    save_chat_message("user", payload.query)
    save_chat_message("system", f"🚀 Launching pilot agent for query: \"{payload.query}\"")
    return {"message": "Agent started successfully."}

@app.post("/api/agent/respond")
def api_respond_agent(payload: ResponsePayload):
    if not runner.state or runner.state["status"] != "paused":
        raise HTTPException(status_code=400, detail="Agent is not waiting for user response.")
        
    runner.state["user_response"] = payload.answer
    runner.state["status"] = "running"
    return {"message": "Answer received, agent resuming..."}

@app.post("/api/agent/stop")
def api_stop_agent():
    runner.stop()
    return {"message": "Agent stopped."}

@app.get("/api/agent/status")
def api_get_agent_status():
    if not runner.state:
        return {
            "status": "idle",
            "logs": [],
            "screenshot": None,
            "pending_question": None,
            "job_index": 0,
            "total_jobs": 0
        }
    screenshot_url = None
    if runner.state.get("screenshot_path"):
        screenshot_url = f"/static/screenshots/{os.path.basename(runner.state['screenshot_path'])}"
        
    return {
        "status": runner.state.get("status", "idle"),
        "logs": runner.logs,
        "screenshot": screenshot_url,
        "pending_question": runner.state.get("pending_question"),
        "job_index": runner.state.get("current_job_index", 0),
        "total_jobs": len(runner.state.get("jobs") or [])
    }

@app.get("/api/agent/stream")
async def api_stream_agent(request: Request):
    async def event_generator():
        # Send initial event
        yield f"data: {json.dumps({'text': 'Connecting to agent session...', 'status': 'running' if runner.active else 'idle'})}\n\n"
        
        while True:
            if await request.is_disconnected():
                break
                
            try:
                # Fetch next event from log queue
                event = runner.log_queue.get_nowait()
                yield f"data: {json.dumps(event)}\n\n"
            except queue.Empty:
                await asyncio.sleep(0.2)
                
    return StreamingResponse(event_generator(), media_type="text/event-stream")

class ChatPayload(BaseModel):
    message: str
    history: list = []

@app.post("/api/chat")
def api_chat(payload: ChatPayload):
    from langchain_core.messages import SystemMessage, HumanMessage, AIMessage
    import re
    
    profile = get_profile()
    preferences = get_preferences()
    
    system_prompt = f"""
You are AI Career Chat, a highly intelligent career assistant. Your goal is to talk with the applicant, guide them, and help them refine their job application preferences, tech stacks, current projects, and overall job search profile.

Applicant Profile Context:
Name: {profile.get('name', 'Unknown')}
Email: {profile.get('email', 'Unknown')}
Phone: {profile.get('phone', 'Unknown')}
Location: {profile.get('location', 'Unknown')}

Current Stored Memory Preferences:
{json.dumps(preferences, indent=2)}

Guidelines:
1. Conduct a natural, friendly chat. Respond to their questions, suggestions, or descriptions about their projects, experience, or career goals.
2. Extract any specific profile/preference values from the user's latest input or conversation context. Keys should be in lowercase and use snake_case (e.g., `current_project`, `expected_ctc`, `willing_to_relocate`, `notice_period`, `skills`, `target_role`, `years_of_experience`, `current_projects`).
3. Output format instructions:
First, output your conversational reply normally.
At the very end of your response, output any extracted facts/preferences inside a block delimited exactly by `===EXTRACTED===` and `===END===` in JSON format.
Example:
Hello! That sounds like a cool project.
===EXTRACTED===
{{
  "current_project": "Cool React App",
  "skills": "React, CSS"
}}
===END===
If no new facts or preferences are mentioned or extracted, set the JSON payload to an empty object {{}}. Do not extract generic conversation as facts; only extract meaningful job-profile preferences or experience details.
"""
    
    messages = [
        SystemMessage(content=system_prompt)
    ]
    
    # Add history
    for msg in payload.history:
        role = msg.get("role", "user")
        content = msg.get("content", "")
        if role == "assistant":
            messages.append(AIMessage(content=content))
        else:
            messages.append(HumanMessage(content=content))
            
    # Add latest message
    messages.append(HumanMessage(content=payload.message))
    
    try:
        from backend.agent import invoke_llm_messages
        full_text = invoke_llm_messages(messages, preferences)
        
        # Parse conversational response and JSON block
        response_text = full_text
        extracted_info = {}
        
        match = re.search(r'===EXTRACTED===\s*(\{.*?\})\s*===END===', full_text, re.DOTALL)
        if match:
            json_str = match.group(1).strip()
            try:
                extracted_info = json.loads(json_str)
                # Clean up response text by stripping the block
                response_text = full_text.split("===EXTRACTED===")[0].strip()
            except Exception as pe:
                print(f"Failed to parse extracted JSON block: {pe}")
        
        # Save any extracted preferences to SQLite
        for k, v in extracted_info.items():
            if k and v:
                # Clean key to make it alphanumeric snake_case
                clean_k = re.sub(r'[^a-z0-9_]', '', k.lower().replace(" ", "_"))
                if clean_k and clean_k not in ["field", "question", "input", "textarea", "select"]:
                    save_preference(clean_k, str(v))
                    
        # Save messages to database
        save_chat_message("user", payload.message)
        save_chat_message("assistant", response_text)
                    
        return {
            "response": response_text,
            "extracted_info": extracted_info,
            "preferences": get_preferences()
        }
    except Exception as e:
        import traceback
        print(f"Error in chat endpoint: {traceback.format_exc()}")
        err_msg = f"Sorry, I encountered an error processing that: {e}"
        save_chat_message("user", payload.message)
        save_chat_message("assistant", err_msg)
        return {
            "response": err_msg,
            "extracted_info": {},
            "preferences": get_preferences()
        }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=False)
