import sqlite3
import os
from datetime import datetime

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "applypilot.db")

def get_db_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_db_connection()
    cursor = conn.cursor()
    
    # 1. User Profile Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS user_profile (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT,
        email TEXT,
        phone TEXT,
        github TEXT,
        linkedin TEXT,
        location TEXT,
        resume_path TEXT
    )
    """)
    
    # Check if a profile row exists, if not insert an empty one
    cursor.execute("SELECT COUNT(*) FROM user_profile")
    if cursor.fetchone()[0] == 0:
        cursor.execute("""
        INSERT INTO user_profile (name, email, phone, github, linkedin, location, resume_path)
        VALUES ('', '', '', '', '', '', '')
        """)
    
    # 2. Preferences Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS preferences (
        question_key TEXT PRIMARY KEY,
        answer TEXT,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
    """)
    
    # 3. Applications Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS applications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        company TEXT,
        job_title TEXT,
        job_url TEXT UNIQUE,
        status TEXT,
        applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
    """)
    
    # 4. Chat History Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS chat_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        role TEXT,
        content TEXT,
        timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
    """)
    
    # Check if chat history has any records, if not insert default welcome message
    cursor.execute("SELECT COUNT(*) FROM chat_history")
    if cursor.fetchone()[0] == 0:
        cursor.execute("""
        INSERT INTO chat_history (role, content)
        VALUES ('assistant', 'Hi there! I am AI Career Chat, your career assistant. Tell me about your background, current projects, skills, or job search criteria, and I will automatically build your profile memory!')
        """)
        
    conn.commit()
    conn.close()

# User Profile CRUD
def get_profile():
    conn = get_db_connection()
    row = conn.execute("SELECT * FROM user_profile LIMIT 1").fetchone()
    conn.close()
    if row:
        return dict(row)
    return {}

def update_profile(name, email, phone, github, linkedin, location, resume_path=None):
    conn = get_db_connection()
    if resume_path is not None:
        conn.execute("""
        UPDATE user_profile 
        SET name = ?, email = ?, phone = ?, github = ?, linkedin = ?, location = ?, resume_path = ?
        WHERE id = 1
        """, (name, email, phone, github, linkedin, location, resume_path))
    else:
        conn.execute("""
        UPDATE user_profile 
        SET name = ?, email = ?, phone = ?, github = ?, linkedin = ?, location = ?
        WHERE id = 1
        """, (name, email, phone, github, linkedin, location))
    conn.commit()
    conn.close()
    return get_profile()

# Preferences CRUD
def get_preferences():
    conn = get_db_connection()
    rows = conn.execute("SELECT question_key, answer, updated_at FROM preferences").fetchall()
    conn.close()
    return {row["question_key"]: row["answer"] for row in rows}

def get_preference(key):
    conn = get_db_connection()
    row = conn.execute("SELECT answer FROM preferences WHERE question_key = ?", (key,)).fetchone()
    conn.close()
    return row["answer"] if row else None

def save_preference(key, value):
    conn = get_db_connection()
    conn.execute("""
    INSERT INTO preferences (question_key, answer, updated_at)
    VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(question_key) DO UPDATE SET
    answer = excluded.answer,
    updated_at = CURRENT_TIMESTAMP
    """, (key, str(value)))
    conn.commit()
    conn.close()

def delete_preference(key):
    conn = get_db_connection()
    conn.execute("DELETE FROM preferences WHERE question_key = ?", (key,))
    conn.commit()
    conn.close()

# Applications Tracker CRUD
def get_applications():
    conn = get_db_connection()
    rows = conn.execute("SELECT * FROM applications ORDER BY applied_at DESC").fetchall()
    conn.close()
    return [dict(row) for row in rows]

def add_application(company, job_title, job_url, status):
    conn = get_db_connection()
    try:
        conn.execute("""
        INSERT INTO applications (company, job_title, job_url, status, applied_at)
        VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(job_url) DO UPDATE SET
        status = excluded.status,
        applied_at = CURRENT_TIMESTAMP
        """, (company, job_title, job_url, status))
        conn.commit()
    except Exception as e:
        print(f"Error adding application: {e}")
    conn.close()

def update_application_status(job_url, status):
    conn = get_db_connection()
    conn.execute("UPDATE applications SET status = ? WHERE job_url = ?", (status, job_url))
    conn.commit()
    conn.close()

# Chat History CRUD
def get_chat_history():
    conn = get_db_connection()
    rows = conn.execute("SELECT role, content FROM chat_history ORDER BY id ASC").fetchall()
    conn.close()
    return [dict(row) for row in rows]

def save_chat_message(role, content):
    conn = get_db_connection()
    conn.execute("INSERT INTO chat_history (role, content) VALUES (?, ?)", (role, content))
    conn.commit()
    conn.close()

def clear_chat_history():
    conn = get_db_connection()
    conn.execute("DELETE FROM chat_history")
    conn.execute("""
    INSERT INTO chat_history (role, content)
    VALUES ('assistant', 'Hi there! I am AI Career Chat, your career assistant. Tell me about your background, current projects, skills, or job search criteria, and I will automatically build your profile memory!')
    """)
    conn.commit()
    conn.close()

# Initialize DB on import to ensure all tables are created
init_db()
