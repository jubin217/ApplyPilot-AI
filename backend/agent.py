import os
import re
import json
import time
from typing import TypedDict, List, Dict, Any, Optional
from langgraph.graph import StateGraph, END
from langchain_ollama import ChatOllama
from playwright.sync_api import sync_playwright

from backend.database import (
    get_profile, get_preferences, save_preference, add_application
)
from backend.tools import search_jobs, extract_form_inputs, capture_screenshot, extract_interactive_elements

try:
    from playwright_stealth import Stealth
except ImportError:
    Stealth = None



OLLAMA_URL = "http://127.0.0.1:11434"

def invoke_llm(prompt: str, preferences: dict, response_json: bool = True) -> str:
    gemini_key = preferences.get("gemini_api_key")
    if gemini_key:
        print("Using Cloud Gemini 2.5 Flash API for fast inference...")
        try:
            import requests
            url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={gemini_key}"
            headers = {"Content-Type": "application/json"}
            payload = {
                "contents": [
                    {
                        "parts": [
                            {
                                "text": prompt
                            }
                        ]
                    }
                ]
            }
            if response_json:
                payload["generationConfig"] = {
                    "responseMimeType": "application/json"
                }
            response = None
            for attempt in range(3):
                response = requests.post(url, headers=headers, json=payload, timeout=25)
                if response.status_code == 200:
                    res_json = response.json()
                    try:
                        return res_json['candidates'][0]['content']['parts'][0]['text']
                    except KeyError:
                        pass
                    break
                elif response.status_code == 429:
                    wait_time = (attempt + 1) * 2
                    print(f"Gemini API returned 429 (Rate Limit). Retrying in {wait_time}s (attempt {attempt+1}/3)...")
                    time.sleep(wait_time)
                else:
                    break
            if response is not None:
                print(f"Gemini API returned code {response.status_code}. Falling back to Ollama...")
        except Exception as e:
            print(f"Gemini API call failed: {e}. Falling back to Ollama...")
            
    # Fallback to local Ollama
    print("Using local Ollama (qwen3:8b) for inference...")
    try:
        llm = ChatOllama(base_url=OLLAMA_URL, model="qwen3:8b", temperature=0.0)
        res = llm.invoke(prompt)
        return res.content.strip()
    except Exception as e:
        raise Exception(f"Local Ollama call failed: {e}")

def invoke_llm_messages(messages: list, preferences: dict) -> str:
    gemini_key = preferences.get("gemini_api_key")
    if gemini_key:
        print("Using Cloud Gemini 2.5 Flash API for chat messages...")
        try:
            import requests
            url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={gemini_key}"
            headers = {"Content-Type": "application/json"}
            
            system_instruction = None
            contents = []
            
            for msg in messages:
                role = "user"
                from langchain_core.messages import SystemMessage, AIMessage, HumanMessage
                if isinstance(msg, SystemMessage):
                    system_instruction = msg.content
                    continue
                elif isinstance(msg, AIMessage):
                    role = "model"
                
                contents.append({
                    "role": role,
                    "parts": [{"text": msg.content}]
                })
                
            payload = {
                "contents": contents
            }
            if system_instruction:
                payload["systemInstruction"] = {
                    "parts": [{"text": system_instruction}]
                }
                
            response = None
            for attempt in range(3):
                response = requests.post(url, headers=headers, json=payload, timeout=25)
                if response.status_code == 200:
                    res_json = response.json()
                    try:
                        return res_json['candidates'][0]['content']['parts'][0]['text']
                    except KeyError:
                        pass
                    break
                elif response.status_code == 429:
                    wait_time = (attempt + 1) * 2
                    print(f"Gemini API returned 429 (Rate Limit). Retrying in {wait_time}s (attempt {attempt+1}/3)...")
                    time.sleep(wait_time)
                else:
                    break
            if response is not None:
                print(f"Gemini API returned code {response.status_code}. Falling back to Ollama...")
        except Exception as e:
            print(f"Gemini API chat failed: {e}. Falling back to Ollama...")
            
    # Fallback to local Ollama
    print("Using local Ollama (qwen3:8b) for chat messages...")
    try:
        llm = ChatOllama(base_url=OLLAMA_URL, model="qwen3:8b", temperature=0.2)
        res = llm.invoke(messages)
        return res.content
    except Exception as e:
        raise Exception(f"Local Ollama chat failed: {e}")

class AgentState(TypedDict):
    query: str
    jobs: List[Dict[str, Any]]
    current_job_index: int
    profile: Dict[str, Any]
    preferences: Dict[str, Any]
    current_step: str
    logs: List[str]
    screenshot_path: Optional[str]
    pending_question: Optional[Dict[str, Any]]
    user_response: Optional[str]
    status: str  # "running" | "paused" | "completed" | "failed"

class BrowserSession:
    def __init__(self):
        self.playwright = None
        self.browser = None
        self.context = None
        self.page = None
    
    def start(self, headless=False):
        if not self.context:
            # 1. Fetch Proxy Settings from Preferences
            preferences = get_preferences()
            proxy_server = preferences.get("proxy_server")
            proxy_username = preferences.get("proxy_username")
            proxy_password = preferences.get("proxy_password")
            
            proxy_config = None
            if proxy_server:
                proxy_config = {
                    "server": proxy_server
                }
                if proxy_username:
                    proxy_config["username"] = proxy_username
                if proxy_password:
                    proxy_config["password"] = proxy_password
                print(f"Routing browser automation traffic via proxy: {proxy_server}")

            self.playwright = sync_playwright().start()
            
            # 2. Launch the dedicated persistent Chromium profile for ApplyPilot
            print("Launching ApplyPilot persistent Chromium browser context...")
            user_data_dir = os.path.join(os.getenv("LOCALAPPDATA"), "ApplyPilot", "User Data")
            os.makedirs(user_data_dir, exist_ok=True)
            
            context_kwargs = {
                "user_data_dir": user_data_dir,
                "headless": headless,
                "proxy": proxy_config,
                "viewport": {"width": 1280, "height": 800},
                "user_agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
                "locale": "en-US",
                "timezone_id": "Asia/Kolkata",
                "args": ["--disable-blink-features=AutomationControlled"]
            }
            
            try:
                self.context = self.playwright.chromium.launch_persistent_context(**context_kwargs)
            except Exception as e:
                print(f"Failed to launch Chromium context: {e}. Retrying without custom arguments...")
                if "args" in context_kwargs:
                    del context_kwargs["args"]
                self.context = self.playwright.chromium.launch_persistent_context(**context_kwargs)

            self.page = self.context.pages[0] if self.context.pages else self.context.new_page()
            
            # Register tab switcher and page close tracker
            def on_page_opened(new_page):
                try:
                    new_page.wait_for_load_state("domcontentloaded", timeout=2000)
                except Exception:
                    pass
                url = new_page.url
                if url and url != "about:blank":
                    print(f"Auto-switched active browser tab to: {url}")
                    self.page = new_page
                
                def on_close(p):
                    if self.page == p:
                        active_pages = [pg for pg in self.context.pages if pg != p]
                        if active_pages:
                            self.page = active_pages[-1]
                            print(f"Switched active browser tab to: {self.page.url}")
                new_page.on("close", on_close)
                
            self.context.on("page", on_page_opened)
            
            if self.page:
                def on_initial_close(p):
                    if self.page == p:
                        active_pages = [pg for pg in self.context.pages if pg != p]
                        if active_pages:
                            self.page = active_pages[-1]
                            print(f"Switched active browser tab to: {self.page.url}")
                self.page.on("close", on_initial_close)
            
            if Stealth:
                try:
                    Stealth().apply_stealth_sync(self.page)
                    print("Playwright Stealth mode activated successfully.")
                except Exception as e:
                    print(f"Failed to activate Playwright Stealth: {e}")
            
    def save_session(self):
        # Browser storage files are updated automatically on disk under launch_persistent_context
        pass

    def stop(self):
        try:
            if self.page:
                self.page.close()
        except Exception:
            pass
        try:
            if self.context:
                self.context.close()
        except Exception:
            pass
        try:
            if self.playwright:
                self.playwright.stop()
        except Exception:
            pass
        self.page = None
        self.context = None
        self.browser = None
        self.playwright = None

# Single global instance
browser_session = BrowserSession()

def human_type(page, selector, text):
    try:
        locator = page.locator(selector)
        locator.scroll_into_view_if_needed()
        locator.focus()
        
        # Select all and delete to clear existing text
        page.keyboard.press("Control+A")
        page.keyboard.press("Backspace")
        
        # Type character by character with randomized delays
        import random
        for char in str(text):
            page.keyboard.type(char)
            time.sleep(random.uniform(0.03, 0.12)) # 30ms to 120ms delay
            
            # Occasional small typo correction or pause
            if random.random() < 0.03:
                time.sleep(random.uniform(0.1, 0.3))
    except Exception as e:
        print(f"Failed to use human_type on {selector}, falling back to fill: {e}")
        try:
            page.fill(selector, str(text))
        except Exception:
            pass

def human_click(locator):
    try:
        locator.scroll_into_view_if_needed()
        locator.hover()
        import random
        time.sleep(random.uniform(0.4, 0.9)) # Human thinking/reaction pause
        locator.click()
    except Exception as e:
        print(f"Failed to use human_click, falling back: {e}")
        locator.click()

def handle_job_board_redirection(page, context, logs):
    url = page.url.lower()
    is_job_board = any(domain in url for domain in [
        "linkedin.com", "indeed.com", "wellfound.com", "glassdoor.com", "glassdoor.co.in", 
        "ziprecruiter.com", "naukri.com", "internshala.com"
    ])
    
    if not is_job_board:
        return page, False
        
    logs.append(f"Detected job board URL: {page.url}. Attempting to locate external application link...")
    
    # Try multiple selectors for the apply button
    apply_selectors = [
        "a:has-text('Apply on company website')",
        "button:has-text('Apply on company website')",
        "a:has-text('Apply on company site')",
        "button:has-text('Apply on company site')",
        "a:has-text('Apply Now')",
        "button:has-text('Apply Now')",
        ".jobs-apply-button",
        "a.indeed-apply-button",
        "button.indeed-apply-button",
        "a:has-text('Apply')",
        "button:has-text('Apply')"
    ]
    
    # Set up a listener for a new page (tab) being opened
    new_page_created = [None]
    def on_page(p):
        new_page_created[0] = p
    context.on("page", on_page)
    
    try:
        button_clicked = False
        for selector in apply_selectors:
            try:
                btn = page.locator(selector).first
                if btn.is_visible() and btn.is_enabled():
                    logs.append(f"Hovering and clicking apply button matching: {selector}")
                    btn.hover()
                    time.sleep(1.0)
                    btn.click()
                    button_clicked = True
                    break
            except Exception:
                continue
                
        if not button_clicked:
            # Fallback to search any link/button with 'apply' in text
            try:
                btn = page.get_by_role("button", name=re.compile("apply", re.IGNORECASE)).first
                if btn.is_visible() and btn.is_enabled():
                    logs.append("Hovering and clicking apply button via role locator.")
                    btn.hover()
                    time.sleep(1.0)
                    btn.click()
                    button_clicked = True
            except Exception:
                pass
                
        if button_clicked:
            # Wait for either a new page to open, or the current page to navigate
            time.sleep(5) # Wait for page load/tab opening
            
            if new_page_created[0]:
                logs.append(f"Redirected to new tab: {new_page_created[0].url}")
                new_p = new_page_created[0]
                new_p.wait_for_load_state("load")
                # Keep parent page open to avoid aborting child tab redirects
                # try:
                #     page.close()
                # except Exception:
                #     pass
                context.remove_listener("page", on_page)
                return new_p, True
            else:
                logs.append(f"Redirected on same tab: {page.url}")
                page.wait_for_load_state("load")
                context.remove_listener("page", on_page)
                return page, True
    except Exception as e:
        logs.append(f"Error handling job board redirection: {e}")
    context.remove_listener("page", on_page)
    return page, False

def is_already_applied(job_url: str, active_url: str) -> bool:
    from backend.database import get_db_connection
    conn = get_db_connection()
    try:
        # 1. Direct match or substring matches
        row = conn.execute(
            "SELECT status FROM applications WHERE job_url = ? OR job_url = ? OR ? LIKE '%' || job_url || '%'",
            (job_url, active_url, active_url)
        ).fetchone()
        if row and row["status"] in ["Applied", "Submitted"]:
            return True
            
        # 2. Extract job IDs (e.g., from LinkedIn or Indeed)
        def extract_job_id(url: str) -> Optional[str]:
            if not url:
                return None
            # LinkedIn job ID matching
            m = re.search(r'(?:jobs/view/|currentJobId=)(\d+)', url)
            if m:
                return m.group(1)
            # Indeed job ID matching (jk=...)
            m2 = re.search(r'jk=([a-f0-9]+)', url)
            if m2:
                return m2.group(1)
            return None

        job_id = extract_job_id(job_url)
        active_id = extract_job_id(active_url)
        
        query_parts = []
        params = []
        if job_id:
            query_parts.append("job_url LIKE ?")
            params.append(f"%{job_id}%")
        if active_id:
            query_parts.append("job_url LIKE ?")
            params.append(f"%{active_id}%")
            
        if query_parts:
            sql = "SELECT status FROM applications WHERE (" + " OR ".join(query_parts) + ")"
            rows = conn.execute(sql, params).fetchall()
            for r in rows:
                if r["status"] in ["Applied", "Submitted"]:
                    return True
    except Exception as e:
        print(f"Error checking is_already_applied: {e}")
    finally:
        conn.close()
    return False

def get_effective_job_url(job_url: str, page_url: str) -> str:
    if not page_url:
        return job_url
    url_lower = page_url.lower()
    is_search = ("linkedin.com/jobs/" in url_lower and "view/" not in url_lower) or \
                ("indeed.com" in url_lower and ("/jobs" in url_lower or "q-" in url_lower)) or \
                ("naukri.com" in url_lower and "jobs-in-" in url_lower) or \
                ("wellfound.com" in url_lower and "/jobs" in url_lower)
                
    has_job_id = "currentJobId=" in page_url or "jk=" in page_url
    if is_search and not has_job_id:
        return job_url
    return page_url

# ----------------- NODES -----------------

def search_node(state: AgentState) -> AgentState:
    state["current_step"] = "search"
    state["logs"].append(f"Searching Yahoo for job board listings matching: '{state['query']}'...")
    
    jobs = search_jobs(
        role=state["query"],
        location="",
        skills=[]
    )
    
    state["jobs"] = jobs
    state["current_job_index"] = 0
    state["logs"].append(f"Found {len(jobs)} potential job applications.")
    return state

def match_node(state: AgentState) -> AgentState:
    state["current_step"] = "match"
    idx = state["current_job_index"]
    
    if idx >= len(state["jobs"]):
        state["logs"].append("No more jobs in search list.")
        state["status"] = "completed"
        return state
        
    job = state["jobs"][idx]
    state["logs"].append(f"Evaluating Job {idx + 1}/{len(state['jobs'])}: {job['job_title']} at {job['company']}...")
    
    profile = get_profile()
    resume_path = profile.get("resume_path")
    
    if not resume_path:
        state["logs"].append("No resume uploaded! Please upload your resume first.")
        state["status"] = "failed"
        return state
        
    # Start the browser if not already running
    browser_session.start(headless=False)
    
    try:
        url = job["url"]
        # If it's a Lever link and does not end in /apply, append it
        if "lever.co" in url:
            base_url = url.split("?")[0]
            if not base_url.endswith("/apply") and not base_url.endswith("/apply/"):
                if base_url.endswith("/"):
                    base_url = base_url[:-1]
                if "/apply" not in base_url:
                    url = base_url + "/apply"
                    job["url"] = url
                    state["logs"].append(f"Redirecting Lever URL to direct application page: {url}")

        browser_session.start(headless=False)
        
        # Check if already applied
        url_lower = url.lower()
        is_search_page = ("linkedin.com/jobs/" in url_lower and "view/" not in url_lower) or \
                         ("indeed.com" in url_lower and ("/jobs" in url_lower or "q-" in url_lower)) or \
                         ("naukri.com" in url_lower and "jobs-in-" in url_lower) or \
                         ("wellfound.com" in url_lower and "/jobs" in url_lower)
                         
        if not is_search_page:
            if is_already_applied(url, url):
                state["logs"].append(f"Skipping {job['company']} - already applied.")
                state["current_step"] = "match_skip"
                state["current_job_index"] += 1
                return state

        response = browser_session.page.goto(url)
        browser_session.page.wait_for_timeout(3000) # Wait for page load
        
        # Check active URL after redirection if not a search page
        active_url = browser_session.page.url
        active_url_lower = active_url.lower()
        is_active_search_page = ("linkedin.com/jobs/" in active_url_lower and "view/" not in active_url_lower) or \
                                ("indeed.com" in active_url_lower and ("/jobs" in active_url_lower or "q-" in active_url_lower)) or \
                                ("naukri.com" in active_url_lower and "jobs-in-" in active_url_lower) or \
                                ("wellfound.com" in active_url_lower and "/jobs" in active_url_lower)
                                
        if not is_active_search_page:
            if is_already_applied(url, active_url):
                state["logs"].append(f"Skipping {job['company']} - already applied (redirected URL).")
                state["current_step"] = "match_skip"
                state["current_job_index"] += 1
                return state

        # 1. Skip if HTTP status indicates error (4xx/5xx or page didn't load)
        if response and response.status >= 400 and response.status != 999:
            state["logs"].append(f"Skipping {job['company']} - Page returned HTTP status {response.status}.")
            state["current_step"] = "match_skip"
            state["current_job_index"] += 1
            return state
            
        browser_session.page.wait_for_timeout(3000) # Wait for page load
        
        screenshot_path = capture_screenshot(browser_session.page, f"job_{idx}")
        state["screenshot_path"] = screenshot_path
        state["logs"].append(f"Successfully matched and opened page for {job['company']}. Handing over to AI...")
        
    except Exception as e:
        state["logs"].append(f"Failed to navigate to {job['url']}. Error: {e}")
        state["current_step"] = "match_skip"
        state["current_job_index"] += 1
        
    return state

import requests
import time


def inject_captcha_token(page, captcha_type: str, token: str):
    """
    Injects the solved CAPTCHA token into the page and fires change events/callbacks.
    """
    try:
        page.evaluate("""([type, tok]) => {
            // Google reCAPTCHA
            let r = document.getElementById('g-recaptcha-response') || document.querySelector('[name="g-recaptcha-response"]');
            if (r) {
                r.innerHTML = tok;
                r.value = tok;
                r.dispatchEvent(new Event('change'));
                r.dispatchEvent(new Event('input'));
            }
            
            // hCaptcha
            let h = document.getElementById('h-captcha-response') || document.querySelector('[name="h-captcha-response"]');
            if (h) {
                h.innerHTML = tok;
                h.value = tok;
                h.dispatchEvent(new Event('change'));
                h.dispatchEvent(new Event('input'));
            }
            
            // Cloudflare Turnstile
            let cf = document.querySelector('[name="cf-turnstile-response"]');
            if (cf) {
                cf.innerHTML = tok;
                cf.value = tok;
                cf.dispatchEvent(new Event('change'));
                cf.dispatchEvent(new Event('input'));
            }
            
            // Try calling success callbacks
            if (typeof window.onCaptchaSuccess === 'function') window.onCaptchaSuccess(tok);
            if (typeof window.onReCaptchaSuccess === 'function') window.onReCaptchaSuccess(tok);
            if (typeof window.hcaptchaCallback === 'function') window.hcaptchaCallback(tok);
            if (typeof window.turnstileCallback === 'function') window.turnstileCallback(tok);
        }""", [captcha_type, token])
    except Exception as e:
        print(f"Error injecting captcha token: {e}")

def solve_via_2captcha(api_key: str, captcha_type: str, sitekey: str, page_url: str, state: AgentState) -> bool:
    try:
        # Determine 2Captcha method
        method = "userrecaptcha"
        if captcha_type == "hcaptcha":
            method = "hcaptcha"
        elif captcha_type == "turnstile":
            method = "turnstile"
            
        # Submit captcha task
        submit_url = "https://2captcha.com/in.php"
        payload = {
            "key": api_key,
            "method": method,
            "googlekey" if captcha_type == "recaptcha" else "sitekey": sitekey,
            "pageurl": page_url,
            "json": 1
        }
        
        response = requests.post(submit_url, data=payload, timeout=15)
        res_json = response.json()
        
        if res_json.get("status") != 1:
            state["logs"].append(f"2Captcha task submission failed: {res_json.get('request')}")
            return False
            
        request_id = res_json.get("request")
        state["logs"].append(f"2Captcha task created. Request ID: {request_id}. Solving...")
        
        # Poll for result
        retrieve_url = "https://2captcha.com/res.php"
        for _ in range(24): # Poll for up to 2 minutes
            time.sleep(5)
            poll_res = requests.get(retrieve_url, params={
                "key": api_key,
                "action": "get",
                "id": request_id,
                "json": 1
            }, timeout=10)
            
            poll_json = poll_res.json()
            if poll_json.get("status") == 1:
                token = poll_json.get("request")
                # Inject token
                inject_captcha_token(browser_session.page, captcha_type, token)
                return True
            elif poll_json.get("request") != "CAPCHA_NOT_READY":
                state["logs"].append(f"2Captcha error: {poll_json.get('request')}")
                return False
                
        state["logs"].append("2Captcha solving timed out.")
    except Exception as e:
        state["logs"].append(f"Error solving via 2Captcha: {e}")
    return False

def solve_via_capsolver(api_key: str, captcha_type: str, sitekey: str, page_url: str, state: AgentState) -> bool:
    try:
        # Determine CapSolver task type
        task_type = "ReCaptchaV2TaskProxyLess"
        if captcha_type == "hcaptcha":
            task_type = "HCaptchaTaskProxyLess"
        elif captcha_type == "turnstile":
            task_type = "AntiTurnstileTaskProxyLess"
            
        # Submit captcha task
        submit_url = "https://api.capsolver.com/createTask"
        payload = {
            "clientKey": api_key,
            "task": {
                "type": task_type,
                "websiteURL": page_url,
                "websiteKey": sitekey
            }
        }
        
        response = requests.post(submit_url, json=payload, timeout=15)
        res_json = response.json()
        
        if res_json.get("errorId") != 0:
            state["logs"].append(f"CapSolver task submission failed: {res_json.get('errorDescription')}")
            return False
            
        task_id = res_json.get("taskId")
        state["logs"].append(f"CapSolver task created. Task ID: {task_id}. Solving...")
        
        # Poll for result
        retrieve_url = "https://api.capsolver.com/getTaskResult"
        for _ in range(24): # Poll for up to 2 minutes
            time.sleep(5)
            poll_res = requests.post(retrieve_url, json={
                "clientKey": api_key,
                "taskId": task_id
            }, timeout=10)
            
            poll_json = poll_res.json()
            if poll_json.get("errorId") != 0:
                state["logs"].append(f"CapSolver error: {poll_json.get('errorDescription')}")
                return False
                
            status = poll_json.get("status")
            if status == "ready":
                token = poll_json.get("solution", {}).get("gRecaptchaResponse") or poll_json.get("solution", {}).get("token")
                if token:
                    # Inject token
                    inject_captcha_token(browser_session.page, captcha_type, token)
                    return True
                else:
                    state["logs"].append("CapSolver did not return a solution token.")
                    return False
            elif status == "failed":
                state["logs"].append("CapSolver task failed.")
                return False
                
        state["logs"].append("CapSolver solving timed out.")
    except Exception as e:
        state["logs"].append(f"Error solving via CapSolver: {e}")
def find_matching_preference(label: str, preferences: dict) -> Optional[str]:
    # Clean and normalize label
    label_clean = re.sub(r'[^a-z0-9_]', '', label.lower().replace(" ", "_"))
    if not label_clean or label_clean in ["field", "question", "input", "textarea", "select"]:
        return None
        
    # 1. Direct match
    if label_clean in preferences:
        return preferences[label_clean]
        
    # 2. Fuzzy match with clean keys
    for pk, pv in preferences.items():
        pk_clean = re.sub(r'[^a-z0-9_]', '', pk.lower().replace(" ", "_"))
        if pk_clean in ["field", "question", "input", "textarea", "select"]:
            continue
            
        # Check for significant matching (at least 5 characters to avoid short false positives)
        if len(pk_clean) >= 5 and (pk_clean in label_clean or label_clean in pk_clean):
            return pv
            
    return None

def fill_form_node(state: AgentState) -> AgentState:
    state["current_step"] = "fill_form"
    idx = state["current_job_index"]
    
    if idx >= len(state["jobs"]):
        state["status"] = "completed"
        return state
        
    job = state["jobs"][idx]
    page = browser_session.page
    
    # Track steps to prevent infinite loop issues on a single page
    step_count = state.get("current_step_count", 0) + 1
    state["current_step_count"] = step_count
    
    if step_count == 1:
        # Wait for page to render fully, especially on initial redirect
        try:
            page.wait_for_load_state("networkidle", timeout=5000)
        except Exception:
            pass
        time.sleep(3)
        
    if step_count > 10:
        state["logs"].append(f"Skipping {job['company']} - Exceeded max of 10 automation steps (possible page loop).")
        state["current_step"] = "match_skip"
        return state

    # 1. Extract interactive controls
    elements = extract_interactive_elements(page)
    state["logs"].append(f"Step {step_count}: Extracted {len(elements)} visible page elements.")

    profile = get_profile()
    preferences = get_preferences()
    resume_path = profile.get("resume_path", "")

    # 2. Pre-fill standard fields and memory preferences to save LLM latency
    pre_filled_any = False
    for elem in elements:
        label = elem["label"]
        selector = elem["selector"]
        ftype = elem["type"]
        val = elem.get("value", "")
        options = elem.get("options", [])
        
        # If already has a value, skip
        if val:
            continue
            
        label_lower = label.lower()
        target_val = None
        action_type = None
        
        # Heuristic matching for standard profile fields
        if "first name" in label_lower or "first_name" in label_lower:
            target_val = profile.get("name", "").split(" ")[0]
            action_type = "fill"
        elif "last name" in label_lower or "last_name" in label_lower:
            parts = profile.get("name", "").split(" ")
            target_val = parts[-1] if len(parts) > 1 else ""
            action_type = "fill"
        elif "full name" in label_lower or "fullname" in label_lower or label_lower == "name":
            target_val = profile.get("name", "")
            action_type = "fill"
        elif "email" in label_lower:
            target_val = profile.get("email", "")
            action_type = "fill"
        elif "phone" in label_lower or "mobile" in label_lower or "contact number" in label_lower:
            target_val = profile.get("phone", "")
            action_type = "fill"
        elif "github" in label_lower:
            target_val = profile.get("github", "")
            action_type = "fill"
        elif "linkedin" in label_lower:
            target_val = profile.get("linkedin", "")
            action_type = "fill"
        elif ftype == "file" or "resume" in label_lower or "cv" in label_lower:
            # Check if resume is already uploaded/present on the page text
            resume_filename = os.path.basename(resume_path) if resume_path else ""
            page_text_lower = page.locator("body").inner_text().lower()
            if resume_filename and resume_filename.lower() in page_text_lower:
                state["logs"].append(f"Resume '{resume_filename}' already appears to be uploaded. Skipping upload.")
                continue
            target_val = resume_path
            action_type = "upload"
            
        # Check stored preferences if not standard
        if not target_val:
            pref_val = find_matching_preference(label, preferences)
            if pref_val is not None:
                target_val = pref_val
                if ftype == "select":
                    action_type = "select"
                elif ftype == "checkbox" or ftype == "radio":
                    action_type = "click"
                    target_val = "check" if str(pref_val).lower() in ["yes", "true", "1", "check"] else "skip"
                else:
                    action_type = "fill"
                    
        if target_val and action_type:
            try:
                if action_type == "upload" and target_val:
                    page.set_input_files(selector, target_val)
                    state["logs"].append(f"Auto-uploaded resume to: '{label}'")
                elif action_type == "select":
                    option_to_select = target_val
                    for opt in options:
                        if target_val.lower() in opt.lower() or opt.lower() in target_val.lower():
                            option_to_select = opt
                            break
                    page.select_option(selector, label=option_to_select)
                    state["logs"].append(f"Auto-selected '{option_to_select}' for: '{label}'")
                elif action_type == "click":
                    if str(target_val).lower() in ["yes", "true", "1", "check"]:
                        page.check(selector)
                        state["logs"].append(f"Auto-checked checkbox/radio: '{label}'")
                else:
                    human_type(page, selector, str(target_val))
                    state["logs"].append(f"Auto-filled field '{label}': {target_val}")
                pre_filled_any = True
            except Exception as e:
                print(f"Failed to auto-fill {label}: {e}")

    if pre_filled_any:
        page.wait_for_timeout(1000)
        # Refresh elements to reflect new values
        elements = extract_interactive_elements(page)

    # 3. CAPTCHA Handling
    from backend.tools import detect_captcha, extract_captcha_sitekey, is_captcha_solved
    captcha_type = None
    if not is_captcha_solved(page):
        captcha_type = detect_captcha(page)
        
    if state.get("user_response") and state.get("pending_question") and state["pending_question"]["key"] == "captcha_solved":
        state["pending_question"] = None
        state["user_response"] = None
        state["status"] = "running"
        state["logs"].append("Resuming application flow after CAPTCHA resolution.")
    elif captcha_type:
        state["logs"].append(f"Detected {captcha_type} on the page!")
        sitekey = extract_captcha_sitekey(page)
        twocaptcha_key = preferences.get("twocaptcha_api_key")
        capsolver_key = preferences.get("capsolver_api_key")
        
        solved = False
        if sitekey and (twocaptcha_key or capsolver_key):
            state["logs"].append(f"Attempting to solve {captcha_type} automatically...")
            if twocaptcha_key:
                solved = solve_via_2captcha(twocaptcha_key, captcha_type, sitekey, page.url, state)
            elif capsolver_key:
                solved = solve_via_capsolver(capsolver_key, captcha_type, sitekey, page.url, state)
                
        if solved:
            state["logs"].append(f"Auto-solved {captcha_type} successfully!")
            state["screenshot_path"] = capture_screenshot(page, f"captcha_solved_{idx}")
        else:
            state["pending_question"] = {
                "key": "captcha_solved",
                "label": "CAPTCHA detected! Please solve the CAPTCHA in the headed browser window, then click Submit to resume.",
                "selector": "",
                "draft": "Solved",
                "confidence": 0.1,
                "type": "text",
                "options": []
            }
            state["status"] = "paused"
            state["screenshot_path"] = capture_screenshot(page, f"captcha_detected_{idx}")
            state["logs"].append(f"Paused on CAPTCHA. Please solve it in the headed browser and submit 'Solved' to continue.")
            return state

    # 4. Handle user answer if resuming from a custom question pause
    if state.get("user_response") and state.get("pending_question"):
        pq = state["pending_question"]
        ans = state["user_response"]
        state["logs"].append(f"Received user answer for '{pq['label']}': {ans}")
        
        save_preference(pq["key"], ans)
        preferences[pq["key"]] = ans
        
        try:
            if pq["type"] == "select":
                options = pq.get("options", [])
                option_to_select = ans
                for opt in options:
                    if ans.lower() in opt.lower() or opt.lower() in ans.lower():
                        option_to_select = opt
                        break
                page.select_option(pq["selector"], label=option_to_select)
            elif pq["type"] == "checkbox" or pq["type"] == "radio":
                if ans.lower() in ["yes", "true", "1", "check"]:
                    page.check(pq["selector"])
            else:
                human_type(page, pq["selector"], ans)
                
            state["logs"].append(f"Filled '{pq['label']}' with '{ans}'")
        except Exception as e:
            state["logs"].append(f"Failed to fill field {pq['label']}. Error: {e}")
            
        state["pending_question"] = None
        state["user_response"] = None
        state["status"] = "running"
        state["screenshot_path"] = capture_screenshot(page, f"filled_{idx}")
        # Refresh elements
        elements = extract_interactive_elements(page)

    # 5. Formulate AI action planning input - Prioritized element compaction (max 30 elements)
    # Group elements into:
    # 1. Form inputs, selects, textareas, checkboxes, radios
    # 2. Actionable buttons (containing keywords like apply, continue, next, submit, agree, accept, confirm, yes, no)
    # 3. Other buttons and remaining interactive controls.
    inputs_and_text = []
    actionable_buttons = []
    other_elements = []
    
    actionable_keywords = ["apply", "continue", "next", "submit", "agree", "accept", "confirm", "yes", "no"]
    
    for elem in elements:
        # Skip elements that are already filled inputs (except buttons)
        if elem.get("value") and elem["type"] not in ["button", "submit"]:
            continue
            
        el_desc = {
            "id": elem["id"],
            "type": elem["type"],
            "label": elem["label"],
            "required": elem.get("required", False)
        }
        if elem["type"] == "select":
            el_desc["options"] = elem.get("options", [])
        if elem.get("value"):
            el_desc["value"] = elem["value"]
            
        etype = elem["type"].lower()
        elabel = elem["label"].lower()
        
        if etype in ["input", "select", "textarea", "checkbox", "radio"]:
            inputs_and_text.append(el_desc)
        elif etype in ["button", "submit"] or "button" in etype:
            if any(kw in elabel for kw in actionable_keywords):
                actionable_buttons.append(el_desc)
            else:
                other_elements.append(el_desc)
        else:
            other_elements.append(el_desc)
            
    # Combine in priority order and limit to max 30
    prioritized_list = inputs_and_text + actionable_buttons + other_elements
    element_list = prioritized_list[:30]

    if not elements:
        state["logs"].append("No interactive elements found on the page. Assuming confirmation or redirecting.")
        state["screenshot_path"] = capture_screenshot(page, f"no_elements_{idx}")
        return state

    body_text = page.locator("body").inner_text()
    text_snippet = body_text[:600].replace('\n', ' ').strip()
    
    # Check for obvious success keywords in the page text first
    success_keywords = ["thank you", "application submitted", "received", "successfully applied", "success", "confirmed"]
    if any(kw in text_snippet.lower() for kw in success_keywords):
        add_application(job["company"], job["job_title"], get_effective_job_url(job["url"], page.url), "Applied")
        state["logs"].append(f"Success confirmation text detected! Job application for {job['company']} completed.")
        state["current_step"] = "match"
        state["screenshot_path"] = capture_screenshot(page, f"success_{idx}")
        return state

    # Read resume text if exists
    resume_text = ""
    if resume_path and os.path.exists(resume_path):
        try:
            from backend.resume_parser import extract_text_from_pdf
            resume_text = extract_text_from_pdf(resume_path)
            resume_text = resume_text[:3000].strip()
        except Exception as e:
            print(f"Error reading resume text for LLM context: {e}")
            
    profile_details = f"""- Target Job Search Query: {state.get('query', 'Unknown')}
- Name: {profile.get('name', 'Unknown')}
- Email: {profile.get('email', 'Unknown')}
- Phone: {profile.get('phone', 'Unknown')}
- Location: {profile.get('location', 'Unknown')}
- GitHub: {profile.get('github', 'Unknown')}
- LinkedIn: {profile.get('linkedin', 'Unknown')}"""

    preferences_details = "\n".join([f"- {k.replace('_', ' ').title()}: {v}" for k, v in preferences.items()])
    if not preferences_details:
        preferences_details = "- None stored yet."
        
    resume_block = f"""\"\"\"
{resume_text}
\"\"\"""" if resume_text else "- No resume text content available."

    db_applied_status = "Already Applied (from database records)" if is_already_applied(job["url"], page.url) else "Not Applied yet (no record in database)"

    state["logs"].append("AI Brain planning next browser action step...")
    
    batch_prompt = f"""
You are the autonomous browser controller for ApplyPilot AI. Your goal is to guide the browser to successfully complete the job application for the candidate.

Target Job & Candidate Profile Details:
{profile_details}

Candidate Stored Memory Preferences (from chat and profile settings):
{preferences_details}

Candidate Resume Text Details:
{resume_block}

Current Page details:
- URL: {page.url}
- Title: {page.title()}
- Page Content Snapshot: {text_snippet}
- Database Applied Record for this Job ID/URL: {db_applied_status}

Visible Page Elements:
{json.dumps(element_list, indent=2)}

Decide the single best NEXT action to take from the following choices:
1. "click": Click a button, link, checkbox, or radio button (e.g., cookie consent "Accept", navigation "Continue", "Next", "Submit Application", "Yes/No" options, or click a job listing card from the sidebar list to view its details). Specify the "id" of the element to click.
2. "fill_fields": Fill one or more custom question inputs on the page. Provide a list of fields with their "id" and "value".
3. "pause": If there is a required custom question you don't know the answer to, pause and ask the user. Provide the element "id" and the exact "question" label.
4. "success": If the page indicates the application was already successfully submitted.
5. "skip": If the page shows the job is closed, expired, or unavailable. Provide a "reason".

If you are on a page containing both a list of job card listings (left/sidebar rail) and a job details view (right panel):
1. **Always look for the "Apply", "Easy Apply", or "Apply Now" button in the active job details view first.** If it is present, your primary action MUST be to click that button (or complete the form if the form is already open). Do NOT click on other job cards if the selected job's apply button is visible and not clicked yet!
2. **Only click on a job card from the sidebar list if:**
   - The selected job has already been successfully applied to (shows "Applied", "Application status: Applied", or the Database Applied Record says "Already Applied").
   - Or the selected job is closed/expired.
   - Or the "Apply" / "Easy Apply" button is missing and you need to load a different job.
3. Once you click a job card, wait for it to load, then click its "Apply" / "Easy Apply" button in the next step before clicking any other job cards!
4. Only choose "success" or "skip" for the whole run if there are no more matching job listings to click on this page, or if you have finished the main search query.

Output ONLY a valid JSON object matching this schema:
{{
  "action": "click" | "fill_fields" | "pause" | "success" | "skip",
  "id": <number, required for click/pause>,
  "fields": [
     {{"id": <number>, "value": "<string>"}}
  ],
  "question": "<string, required for pause>",
  "reason": "<string, required for skip>"
}}
"""
    try:
        content = invoke_llm(batch_prompt, preferences, response_json=True)
        content = content.strip()
        match = re.search(r'\{.*\}', content, re.DOTALL)
        if match:
            content = match.group(0)
            
        decision = json.loads(content)
        action = decision.get("action")
        
        if action == "success":
            add_application(job["company"], job["job_title"], get_effective_job_url(job["url"], page.url), "Applied")
            state["logs"].append(f"AI marked page as submission success. Application for {job['company']} completed!")
            state["current_step"] = "match"
            state["screenshot_path"] = capture_screenshot(page, f"success_{idx}")
            
        elif action == "skip":
            reason = decision.get("reason", "Unknown reason")
            state["logs"].append(f"AI decided to skip job: {reason}")
            state["current_step"] = "match_skip"
            
        elif action == "click":
            planned_id = decision.get("id")
            target_el = next((el for el in elements if el["id"] == planned_id), None)
            if target_el:
                state["logs"].append(f"AI executing click on element '{target_el['label']}'...")
                btn_loc = page.locator(target_el["selector"])
                btn_loc.scroll_into_view_if_needed()
                human_click(btn_loc)
                # Wait for any navigation or DOM update
                page.wait_for_timeout(4000)
                state["screenshot_path"] = capture_screenshot(page, f"click_{idx}_{planned_id}")
            else:
                state["logs"].append(f"Element ID {planned_id} not found in DOM list.")
                
        elif action == "fill_fields":
            planned_fields = decision.get("fields", [])
            for field in planned_fields:
                field_id = field["id"]
                field_val = field["value"]
                target_el = next((el for el in elements if el["id"] == field_id), None)
                if target_el:
                    try:
                        if target_el["type"] == "select":
                            page.select_option(target_el["selector"], label=field_val)
                        else:
                            human_type(page, target_el["selector"], field_val)
                        state["logs"].append(f"AI filled '{target_el['label']}' with '{field_val}'")
                        key_name = re.sub(r'[^a-z0-9_]', '', target_el["label"].lower().replace(" ", "_"))[:40]
                        save_preference(key_name, field_val)
                    except Exception as fe:
                        state["logs"].append(f"Failed to fill '{target_el['label']}': {fe}")
            page.wait_for_timeout(1000)
            state["screenshot_path"] = capture_screenshot(page, f"filled_{idx}")
            
        elif action == "pause":
            planned_id = decision.get("id")
            planned_question = decision.get("question")
            target_el = next((el for el in elements if el["id"] == planned_id), None)
            if target_el:
                state["pending_question"] = {
                    "key": re.sub(r'[^a-z0-9_]', '', target_el["label"].lower().replace(" ", "_"))[:40],
                    "label": planned_question or target_el["label"],
                    "selector": target_el["selector"],
                    "draft": "",
                    "confidence": 0.5,
                    "type": target_el["type"],
                    "options": target_el.get("options", [])
                }
                state["status"] = "paused"
                state["screenshot_path"] = capture_screenshot(page, f"paused_{idx}")
                state["logs"].append(f"Paused on question '{target_el['label']}'. Prompting user...")
            else:
                state["logs"].append("AI attempted to pause but provided invalid element ID.")
                
    except Exception as e:
        state["logs"].append(f"AI planning iteration failed: {e}. Retrying fallback click...")
        # Check standard submit selectors as fallback
        submit_selectors = ["button[type='submit']", "button:has-text('Submit')", "button:has-text('Apply')"]
        clicked = False
        for sel in submit_selectors:
            try:
                btn = page.locator(sel).first
                if btn.is_visible() and btn.is_enabled():
                    human_click(btn)
                    clicked = True
                    state["logs"].append(f"Clicked fallback submit: {sel}")
                    break
            except Exception:
                continue
        if not clicked:
            state["current_job_index"] += 1
            state["current_step_count"] = 0

    return state

def submit_node(state: AgentState) -> AgentState:
    idx = state["current_job_index"]
    
    if idx >= len(state["jobs"]):
        state["status"] = "completed"
        return state
        
    # If skipped during fill form, skip submit node logic entirely
    if state.get("current_step") == "match_skip":
        state["current_step"] = "submit"
        state["current_job_index"] += 1
        state["current_step_count"] = 0
        return state
        
    state["current_step"] = "submit"
    job = state["jobs"][idx]
    page = browser_session.page
    
    # Check if already applied during the autonomous fill_form phase
    if is_already_applied(job["url"], page.url):
        state["logs"].append(f"Application status verified for {job['company']}.")
        state["current_job_index"] += 1
        state["current_step_count"] = 0
        return state
        
    # Heuristic fallback submission if not applied yet
    try:
        submit_selectors = [
            "button[type='submit']",
            "input[type='submit']",
            "#submit-button",
            ".submit-button",
            "button:has-text('Submit Application')",
            "button:has-text('Submit')",
            "button:has-text('Apply')"
        ]
        
        submitted = False
        for selector in submit_selectors:
            try:
                btn = page.locator(selector).first
                if btn.is_visible() and btn.is_enabled():
                    human_click(btn)
                    submitted = True
                    state["logs"].append(f"Fallback clicked submit button matching: {selector}")
                    break
            except Exception:
                continue
                
        if submitted:
            page.wait_for_timeout(5000)
            state["screenshot_path"] = capture_screenshot(page, f"success_{idx}")
            add_application(job["company"], job["job_title"], get_effective_job_url(job["url"], page.url), "Applied")
            state["logs"].append(f"Successfully submitted application for {job['job_title']} at {job['company']}!")
        else:
            state["logs"].append("Could not find a valid submit button. Saving as pending.")
            add_application(job["company"], job["job_title"], get_effective_job_url(job["url"], page.url), "Pending submission")
            
    except Exception as e:
        state["logs"].append(f"Error during submission. Saving as failed. Error: {e}")
        add_application(job["company"], job["job_title"], get_effective_job_url(job["url"], page.url), "Failed")
        
    state["current_job_index"] += 1
    state["current_step_count"] = 0
    return state

# ----------------- ROUTING LOGIC -----------------

def route_next(state: AgentState):
    if state["status"] == "paused":
        return "fill_form" # Stay paused at fill_form
        
    if state["status"] == "completed" or state["status"] == "failed":
        return END
        
    # Standard linear flow based on current step
    step = state["current_step"]
    if step == "search":
        return "match"
    elif step == "match":
        # Check if we finished all jobs
        if state["current_job_index"] >= len(state["jobs"]):
            return END
        return "fill_form"
    elif step == "match_skip":
        if state["current_job_index"] >= len(state["jobs"]):
            return END
        return "match"
    elif step == "fill_form":
        if state["current_step"] in ["match", "match_skip"]:
            return "match"
        return "fill_form"
    elif step == "submit":
        return "match"
    else:
        return END

# Build LangGraph
workflow = StateGraph(AgentState)

# Add Nodes
workflow.add_node("search", search_node)
workflow.add_node("match", match_node)
workflow.add_node("fill_form", fill_form_node)
workflow.add_node("submit", submit_node)

# Set Entry Point
workflow.set_entry_point("search")

# Add Conditional Edges
workflow.add_conditional_edges(
    "search",
    route_next,
    {
        "match": "match",
        END: END
    }
)
workflow.add_conditional_edges(
    "match",
    route_next,
    {
        "fill_form": "fill_form",
        "match": "match",
        END: END
    }
)
workflow.add_conditional_edges(
    "fill_form",
    route_next,
    {
        "submit": "submit",
        "fill_form": "fill_form", # Paused state routes back to itself
        END: END
    }
)
workflow.add_conditional_edges(
    "submit",
    route_next,
    {
        "match": "match",
        END: END
    }
)

app_agent = workflow.compile()
