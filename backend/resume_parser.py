import os
import json
from pypdf import PdfReader
from backend.database import get_preferences
from backend.agent import invoke_llm

def extract_text_from_pdf(pdf_path: str) -> str:
    """Extract text from PDF file."""
    if not os.path.exists(pdf_path):
        raise FileNotFoundError(f"Resume file not found at {pdf_path}")
    
    reader = PdfReader(pdf_path)
    text = ""
    for page in reader.pages:
        page_text = page.extract_text()
        if page_text:
            text += page_text + "\n"
    return text.strip()

import re

def parse_resume_with_llm(resume_text: str) -> dict:
    """Parse resume text into structured user profile details using regex and Qwen3."""
    # 1. Regex extractions (instantaneous)
    email_match = re.search(r'[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}', resume_text)
    email = email_match.group(0) if email_match else ""
    
    phone_match = re.search(r'\+?[0-9][0-9\s-]{7,15}[0-9]', resume_text)
    phone = phone_match.group(0) if phone_match else ""
    
    github_match = re.search(r'github\.com/[a-zA-Z0-9_-]+', resume_text)
    github = f"https://{github_match.group(0)}" if github_match else ""
    
    linkedin_match = re.search(r'linkedin\.com/in/[a-zA-Z0-9_-]+', resume_text)
    linkedin = f"https://{linkedin_match.group(0)}" if linkedin_match else ""

    # Try to find a simple location (e.g. Bangalore, India)
    location_match = re.search(r'(?:Bangalore|Pune|Hyderabad|Mumbai|Delhi|Noida|Chennai|Kolkata|Gurgaon|India)', resume_text, re.IGNORECASE)
    location = location_match.group(0) if location_match else ""
    
    preferences = get_preferences()
    
    # Send only the first 2500 chars containing contact/skills block
    truncated_text = resume_text[:2500]
    
    prompt = f"""
Given the resume text, extract:
1. The applicant's full name.
2. A list of key technical skills (maximum 12).
Provide output strictly in JSON format:
{{
  "name": "Full Name",
  "skills": ["Skill1", "Skill2"]
}}

Resume text:
\"\"\"
{truncated_text}
\"\"\"
"""
    try:
        response_content = invoke_llm(prompt, preferences, response_json=True)
        parsed_data = json.loads(response_content)
        return {
            "name": parsed_data.get("name", ""),
            "email": email,
            "phone": phone,
            "github": github,
            "linkedin": linkedin,
            "location": location,
            "skills": parsed_data.get("skills", [])
        }
    except Exception as e:
        print(f"Error parsing resume with LLM: {e}")
        return {
            "name": "",
            "email": email,
            "phone": phone,
            "github": github,
            "linkedin": linkedin,
            "location": location,
            "skills": []
        }

def parse_resume(pdf_path: str) -> dict:
    """Full pipeline: extract text and parse with LLM."""
    try:
        text = extract_text_from_pdf(pdf_path)
        if not text:
            print("Warning: Extracted text is empty.")
            return {}
        return parse_resume_with_llm(text)
    except Exception as e:
        print(f"Error in resume parser: {e}")
        return {}
