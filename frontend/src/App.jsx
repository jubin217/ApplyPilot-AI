import React, { useState, useEffect, useRef } from 'react';
import {
  LayoutDashboard,
  User,
  HeartHandshake,
  Bot,
  History,
  UploadCloud,
  Trash2,
  Play,
  Square,
  Send,
  Loader2,
  Eye,
  CheckCircle2,
  AlertCircle,
  XCircle,
  Plus,
  ExternalLink,
  Briefcase,
  MessageSquare,
  PanelLeft,
  PanelRight,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  FileText
} from 'lucide-react';

function App() {
  const [activeTab, setActiveTab] = useState('chat');
  const [isLeftSidebarOpen, setIsLeftSidebarOpen] = useState(true);
  const [isRightSidebarOpen, setIsRightSidebarOpen] = useState(false);
  const [activeModal, setActiveModal] = useState(null);
  const [chatMode, setChatMode] = useState('chat');
  const [isOnboarding, setIsOnboarding] = useState(false);
  const [showWelcomePopup, setShowWelcomePopup] = useState(false);
  
  // Profile state
  const [profile, setProfile] = useState({
    name: '',
    email: '',
    phone: '',
    github: '',
    linkedin: '',
    location: '',
    resume_path: ''
  });
  const [resumeFile, setResumeFile] = useState(null);
  const [isParsingResume, setIsParsingResume] = useState(false);
  const [saveProfileSuccess, setSaveProfileSuccess] = useState(false);
  
  // Preferences state
  const [preferences, setPreferences] = useState({});
  const [newKey, setNewKey] = useState('');
  const [newValue, setNewValue] = useState('');
  
  // Job applications state
  const [applications, setApplications] = useState([]);
  const [viewingScreenshot, setViewingScreenshot] = useState(null);

  // Agent State
  const [query, setQuery] = useState('Apply for frontend React developer jobs in Bangalore');
  const [agentLogs, setAgentLogs] = useState([]);
  const [agentStatus, setAgentStatus] = useState('idle'); // idle, running, paused, completed, failed
  const [currentScreenshot, setCurrentScreenshot] = useState(null);
  const [pendingQuestion, setPendingQuestion] = useState(null);
  const [userAnswer, setUserAnswer] = useState('');
  const [progress, setProgress] = useState({ current: 0, total: 0 });

  // Chat state
  const [chatInput, setChatInput] = useState('');
  const [chatHistory, setChatHistory] = useState([
    { role: 'assistant', content: 'Hi there! I am AI Career Chat, your career assistant. Tell me about your background, current projects, skills, or job search criteria, and I will automatically build your profile memory!' }
  ]);
  const [isSendingChat, setIsSendingChat] = useState(false);

  const terminalEndRef = useRef(null);
  const chatEndRef = useRef(null);
  const pollIntervalRef = useRef(null);

  // Scroll to bottom of chat when history updates
  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatHistory]);

  // Fetch initial profile, preferences, applications with auto-retries if backend is slow
  useEffect(() => {
    let profileFetched = false;
    let prefsFetched = false;
    let appsFetched = false;
    let chatFetched = false;

    const tryFetchAll = async () => {
      if (!profileFetched) {
        try {
          const res = await fetch('/api/profile');
          if (res.ok) {
            const data = await res.json();
            setProfile(data);
            profileFetched = true;
            if (!data.name || !data.email) {
              setIsOnboarding(true);
            }
          }
        } catch (e) {
          console.warn("Profile fetch failed, retrying in 2s...", e);
        }
      }

      if (!prefsFetched) {
        try {
          const res = await fetch('/api/preferences');
          if (res.ok) {
            const data = await res.json();
            setPreferences(data);
            prefsFetched = true;
          }
        } catch (e) {
          console.warn("Preferences fetch failed, retrying in 2s...", e);
        }
      }

      if (!appsFetched) {
        try {
          const res = await fetch('/api/applications');
          if (res.ok) {
            const data = await res.json();
            setApplications(data);
            appsFetched = true;
          }
        } catch (e) {
          console.warn("Applications fetch failed, retrying in 2s...", e);
        }
      }

      if (!chatFetched) {
        try {
          const res = await fetch('/api/chat/history');
          if (res.ok) {
            const data = await res.json();
            if (data && data.length > 0) {
              setChatHistory(data);
            }
            chatFetched = true;
          }
        } catch (e) {
          console.warn("Chat history fetch failed, retrying in 2s...", e);
        }
      }

      if (!profileFetched || !prefsFetched || !appsFetched || !chatFetched) {
        setTimeout(tryFetchAll, 2000);
      }
    };

    tryFetchAll();
  }, []);

  // Scroll to bottom of terminal when logs update
  useEffect(() => {
    if (terminalEndRef.current) {
      terminalEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [agentLogs]);

  // Clean up polling interval on unmount
  useEffect(() => {
    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
      }
    };
  }, []);

  const fetchProfile = async () => {
    try {
      const res = await fetch('/api/profile');
      const data = await res.json();
      setProfile(data);
    } catch (e) {
      console.error("Error fetching profile", e);
    }
  };

  const fetchPreferences = async () => {
    try {
      const res = await fetch('/api/preferences');
      const data = await res.json();
      setPreferences(data);
    } catch (e) {
      console.error("Error fetching preferences", e);
    }
  };

  const fetchApplications = async () => {
    try {
      const res = await fetch('/api/applications');
      const data = await res.json();
      setApplications(data);
    } catch (e) {
      console.error("Error fetching applications", e);
    }
  };

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    setSaveProfileSuccess(false);
    
    const formData = new FormData();
    formData.append('name', profile.name);
    formData.append('email', profile.email);
    formData.append('phone', profile.phone);
    formData.append('github', profile.github);
    formData.append('linkedin', profile.linkedin);
    formData.append('location', profile.location);
    if (resumeFile) {
      formData.append('resume', resumeFile);
      setIsParsingResume(true);
    }

    try {
      const res = await fetch('/api/profile', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      setProfile(data);
      setSaveProfileSuccess(true);
      setResumeFile(null);
      
      // Refresh preferences since resume parsing updates skills memory
      fetchPreferences();
      
      // If onboarding is active, switch to chat tab and show welcome popup
      if (isOnboarding) {
        setIsOnboarding(false);
        setShowWelcomePopup(true);
      }
    } catch (e) {
      console.error("Error saving profile", e);
    } finally {
      setIsParsingResume(false);
    }
  };

  const handleAddPreference = async (e) => {
    e.preventDefault();
    if (!newKey || !newValue) return;
    
    try {
      const res = await fetch('/api/preferences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [newKey.toLowerCase().replace(/ /g, '_')]: newValue })
      });
      const data = await res.json();
      setPreferences(data);
      setNewKey('');
      setNewValue('');
    } catch (e) {
      console.error("Error saving preference", e);
    }
  };

  const handleDeletePreference = async (key) => {
    try {
      const res = await fetch(`/api/preferences/${key}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      setPreferences(data);
    } catch (e) {
      console.error("Error deleting preference", e);
    }
  };

  const pollAgentStatus = async () => {
    try {
      const res = await fetch('/api/agent/status');
      if (!res.ok) return;
      const data = await res.json();
      
      if (data.logs) {
        const formattedLogs = data.logs.map(log => ({
          time: new Date(log.time * 1000).toLocaleTimeString(),
          text: log.text
        }));
        setAgentLogs(formattedLogs);
      }
      
      if (data.screenshot) {
        setCurrentScreenshot(`${data.screenshot}?t=${new Date().getTime()}`);
      }
      
      if (data.status) {
        setAgentStatus(data.status);
        
        if (data.status === 'completed' || data.status === 'failed') {
          if (pollIntervalRef.current) {
            clearInterval(pollIntervalRef.current);
            pollIntervalRef.current = null;
          }
          fetchApplications(); // Reload applied list
        }
      }
      
      if (data.pending_question) {
        setPendingQuestion(prevQuestion => {
          if (!prevQuestion || prevQuestion.label !== data.pending_question.label) {
            setUserAnswer(data.pending_question.draft || '');
          }
          return data.pending_question;
        });
      } else {
        setPendingQuestion(null);
      }

      if (data.job_index !== undefined && data.total_jobs !== undefined) {
        setProgress({ current: data.job_index, total: data.total_jobs });
      }
    } catch (e) {
      console.error("Error polling agent status", e);
    }
  };

  const startAgent = async (customQuery) => {
    const queryToUse = customQuery || query;
    setAgentLogs([]);
    setCurrentScreenshot(null);
    setPendingQuestion(null);
    setAgentStatus('running');
    setProgress({ current: 0, total: 0 });
    setIsRightSidebarOpen(true);

    try {
      const res = await fetch('/api/agent/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: queryToUse })
      });
      
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || "Failed to start agent.");
      }

      // Start polling status
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
      }
      
      // Fetch immediately once
      pollAgentStatus();
      
      // Set up interval every 800ms
      pollIntervalRef.current = setInterval(pollAgentStatus, 800);

    } catch (e) {
      setAgentStatus('failed');
      setAgentLogs(prev => [...prev, { time: new Date().toLocaleTimeString(), text: `Error: ${e.message}` }]);
    }
  };

  const stopAgent = async () => {
    try {
      await fetch('/api/agent/stop', { method: 'POST' });
      setAgentStatus('idle');
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
    } catch (e) {
      console.error(e);
    }
  };

  const submitUserResponse = async () => {
    if (!userAnswer) return;
    
    try {
      await fetch('/api/agent/respond', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answer: userAnswer })
      });
      setPendingQuestion(null);
      setUserAnswer('');
    } catch (e) {
      console.error("Error submitting user response", e);
    }
  };

  const handleSendChat = async (e) => {
    if (e) e.preventDefault();
    if (!chatInput.trim()) return;

    const userMsg = chatInput;
    setChatInput('');
    
    if (chatMode === 'apply') {
      setChatHistory(prev => [
        ...prev,
        { role: 'user', content: userMsg },
        { role: 'system', content: `🚀 Launching pilot agent for query: "${userMsg}"` }
      ]);
      startAgent(userMsg);
      return;
    }

    const updatedHistory = [...chatHistory, { role: 'user', content: userMsg }];
    setChatHistory(updatedHistory);
    setIsSendingChat(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: userMsg,
          history: chatHistory.slice(-10)
        })
      });
      const data = await res.json();
      
      setChatHistory(prev => [...prev, { role: 'assistant', content: data.response }]);
      if (data.preferences) {
        setPreferences(data.preferences);
      }
    } catch (e) {
      console.error("Error sending chat", e);
      setChatHistory(prev => [...prev, { role: 'assistant', content: "Sorry, I had trouble processing that message. Please try again." }]);
    } finally {
      setIsSendingChat(false);
    }
  };

  if (isOnboarding) {
    return (
      <div className="onboarding-container">
        <div className="onboarding-card glass-panel" style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ display: 'inline-flex', background: 'linear-gradient(135deg, #00f2fe 0%, #7f00ff 100%)', width: '50px', height: '50px', borderRadius: '14px', alignItems: 'center', justifyContent: 'center', marginBottom: '1rem', boxShadow: 'var(--glow-shadow-strong)' }}>
              <Bot size={28} color="#000" />
            </div>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', margin: '0 0 0.5rem 0' }} className="gradient-text">Welcome to ApplyPilot AI</h2>
            <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.95rem' }}>Set up your candidate pilot profile and upload your resume to start applying autonomously.</p>
          </div>

          <form onSubmit={handleProfileSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Full Name</label>
                <input type="text" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} placeholder="e.g. John Doe" required />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Email Address</label>
                <input type="email" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} placeholder="e.g. john@example.com" required />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Phone Number</label>
                <input type="tel" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} placeholder="e.g. +91 98765 43210" required />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Location</label>
                <input type="text" value={profile.location} onChange={(e) => setProfile({ ...profile, location: e.target.value })} placeholder="e.g. Bangalore, India" required />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>GitHub Profile</label>
                <input type="text" value={profile.github} onChange={(e) => setProfile({ ...profile, github: e.target.value })} placeholder="e.g. https://github.com/johndoe" />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>LinkedIn Profile</label>
                <input type="text" value={profile.linkedin} onChange={(e) => setProfile({ ...profile, linkedin: e.target.value })} placeholder="e.g. https://linkedin.com/in/johndoe" />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Resume Upload (PDF Only)</label>
              <div style={{ border: '2px dashed var(--border-color)', borderRadius: '12px', padding: '2rem', textAlign: 'center', cursor: 'pointer', background: 'rgba(255,255,255,0.01)', transition: 'border-color 0.2s' }} onClick={() => document.getElementById('onboarding-resume-input').click()}>
                <input type="file" id="onboarding-resume-input" accept=".pdf" style={{ display: 'none' }} onChange={(e) => setResumeFile(e.target.files[0])} />
                <UploadCloud size={32} color="var(--text-secondary)" style={{ marginBottom: '0.5rem' }} />
                {resumeFile ? (
                  <p style={{ margin: 0, fontWeight: 500, color: 'var(--color-cyan)' }}>Selected: {resumeFile.name}</p>
                ) : (
                  <p style={{ margin: 0, color: 'var(--text-secondary)' }}>Click to select your PDF resume (required)</p>
                )}
              </div>
            </div>

            {isParsingResume && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--color-cyan)', fontSize: '0.9rem', justifyContent: 'center' }}>
                <Loader2 size={16} className="pulse-glow" style={{ animation: 'spin 1s linear infinite' }} />
                <span>Qwen3 is extracting profile information from resume PDF...</span>
              </div>
            )}

            <button type="submit" className="btn-primary" style={{ width: '100%', height: '48px', justifyContent: 'center', fontSize: '1rem', marginTop: '1rem' }} disabled={isParsingResume || (!resumeFile && !profile.resume_path)}>
              Save & Get Started
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="app-layout">
      {/* Left Sidebar */}
      <aside className={`sidebar sidebar-left ${isLeftSidebarOpen ? '' : 'collapsed'}`}>
        <div style={{ padding: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.75rem', borderBottom: '1px solid var(--border-color)', height: '60px', boxSizing: 'border-box' }}>
          <div style={{ background: 'linear-gradient(135deg, #00f2fe 0%, #7f00ff 100%)', width: '30px', height: '30px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: 'var(--glow-shadow)' }}>
            <Bot size={16} color="#000" />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.05rem', fontFamily: 'var(--font-display)', fontWeight: 700 }} className="gradient-text">ApplyPilot AI</h1>
          </div>
          <button style={{ marginLeft: 'auto', background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }} onClick={() => setIsLeftSidebarOpen(false)}>
            <ChevronLeft size={18} />
          </button>
        </div>

        {/* Clear/New Chat button */}
        <div style={{ padding: '1rem' }}>
          <button className="btn-secondary" style={{ width: '100%', justifyContent: 'flex-start', gap: '0.5rem', fontSize: '0.85rem' }} onClick={async () => {
            try {
              const res = await fetch('/api/chat/history', { method: 'DELETE' });
              if (res.ok) {
                const data = await res.json();
                setChatHistory(data);
              }
            } catch (e) {
              console.error("Error clearing chat history", e);
              setChatHistory([
                { role: 'assistant', content: 'Hi there! I am AI Career Chat, your career assistant. Tell me about your background, current projects, skills, or job search criteria, and I will automatically build your profile memory!' }
              ]);
            }
            setShowWelcomePopup(true);
          }}>
            <Plus size={16} /> New Session
          </button>
        </div>

        {/* Left Sidebar Menu items */}
        <nav style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', padding: '0 0.5rem', flexGrow: 1, overflowY: 'auto' }}>
          <button className="nav-link" onClick={() => setActiveModal('dashboard')}>
            <LayoutDashboard size={18} /> Dashboard
          </button>
          <button className="nav-link" onClick={() => setActiveModal('profile')}>
            <User size={18} /> Profile Details
          </button>
          <button className="nav-link" onClick={() => setActiveModal('preferences')}>
            <HeartHandshake size={18} /> Memory & Preference
          </button>
          <button className="nav-link" onClick={() => setActiveModal('tracker')}>
            <History size={18} /> Job Tracker
          </button>
        </nav>

        {/* Footer info */}
        <div style={{ borderTop: '1px solid var(--border-color)', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.85rem' }}>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Resume: {profile.resume_path ? profile.resume_path.split('\\').pop().split('/').pop() : 'None'}</span>
        </div>
      </aside>

      {/* Main Chat Container */}
      <div className="main-chat-container">
        {/* Header */}
        <header className="chat-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            {!isLeftSidebarOpen && (
              <button style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', padding: '4px' }} onClick={() => setIsLeftSidebarOpen(true)}>
                <PanelLeft size={20} />
              </button>
            )}
            <span className="chat-header-title">AI Career Chat</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <button 
              className={`btn-secondary`} 
              style={{ 
                padding: '0.4rem 0.75rem', 
                fontSize: '0.8rem', 
                display: 'flex', 
                alignItems: 'center', 
                gap: '0.25rem',
                borderColor: isRightSidebarOpen ? 'var(--color-cyan)' : 'var(--border-color)',
                background: isRightSidebarOpen ? 'rgba(0, 242, 254, 0.05)' : 'transparent',
                color: isRightSidebarOpen ? 'var(--color-cyan)' : 'var(--text-primary)'
              }}
              onClick={() => setIsRightSidebarOpen(!isRightSidebarOpen)}
            >
              <PanelRight size={16} /> {isRightSidebarOpen ? 'Close Pilot View' : 'Open Pilot View'}
            </button>
          </div>
        </header>

        {/* Chat Message container */}
        <div className="chat-messages-container">
          <div className="chat-messages-wrapper">
            {chatHistory.map((msg, i) => (
              <div key={i} className={`chat-bubble ${msg.role}`}>
                <div className={`bubble-avatar ${msg.role}`}>
                  {msg.role === 'user' ? 'U' : msg.role === 'system' ? '🤖' : 'C'}
                </div>
                <div className="bubble-content">
                  <div style={{ fontWeight: 600, fontSize: '0.8rem', color: msg.role === 'user' ? 'var(--color-cyan)' : 'var(--text-muted)', marginBottom: '0.25rem' }}>
                    {msg.role === 'user' ? 'You' : msg.role === 'system' ? 'System Notification' : 'AI Career Chat'}
                  </div>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{msg.content}</div>
                </div>
              </div>
            ))}
            {isSendingChat && (
              <div className="chat-bubble assistant">
                <div className="bubble-avatar assistant">C</div>
                <div className="bubble-content" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-muted)' }}>
                  <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />
                  <span>AI Career Chat is thinking and updating profile memory...</span>
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>
        </div>

        {/* Bottom Input Area */}
        <div className="chat-input-container">
          <div className="chat-input-wrapper">
            {/* Quick action buttons if chat is empty or just welcome */}
            {chatHistory.length <= 1 && (
              <div style={{ display: 'flex', gap: '0.5rem', padding: '0.5rem', borderBottom: '1px solid var(--border-color)', flexWrap: 'wrap' }}>
                <button className="btn-secondary" style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }} onClick={() => setChatInput("I am currently working on a React-based CRM app using Tailwind and GraphQL.")}>
                  Describe CRM project
                </button>
                <button className="btn-secondary" style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }} onClick={() => setChatInput("I am willing to relocate and expect a salary of 8 LPA.")}>
                  Describe CTC & Relocation
                </button>
                <button className="btn-secondary" style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }} onClick={() => setChatInput("I have 2 years of experience as a junior software engineer.")}>
                  Describe experience
                </button>
              </div>
            )}

            <form onSubmit={handleSendChat} className="chat-input-main">
              {/* Mode switch pill */}
              <div className="mode-toggle-pill">
                <button 
                  type="button" 
                  className={`mode-toggle-btn ${chatMode === 'chat' ? 'active' : ''}`}
                  onClick={() => setChatMode('chat')}
                >
                  Chat
                </button>
                <button 
                  type="button" 
                  className={`mode-toggle-btn ${chatMode === 'apply' ? 'active' : ''}`}
                  onClick={() => setChatMode('apply')}
                >
                  🚀 Apply
                </button>
              </div>

              <input 
                type="text" 
                value={chatInput} 
                onChange={(e) => setChatInput(e.target.value)} 
                placeholder={chatMode === 'apply' ? "Enter job role and location to search & apply (e.g. Frontend developer in Bangalore)..." : "Ask AI Career Chat to update memory, review details, or ask career advice..."}
                disabled={isSendingChat || agentStatus === 'running' || agentStatus === 'paused'}
              />

              {agentStatus === 'running' || agentStatus === 'paused' ? (
                <button type="button" className="btn-secondary" style={{ padding: '0.5rem 1rem', color: 'var(--color-danger)', borderColor: 'rgba(239,68,68,0.2)' }} onClick={stopAgent}>
                  <Square size={16} fill="var(--color-danger)" /> Abort
                </button>
              ) : (
                <button type="submit" className="btn-primary" style={{ padding: '0.5rem 1rem' }} disabled={isSendingChat || !chatInput.trim()}>
                  <Send size={16} />
                </button>
              )}
            </form>
          </div>
        </div>
      </div>

      {/* Right Sidebar (Agent Logs & Chromium Viewport) */}
      <aside className={`sidebar sidebar-right ${isRightSidebarOpen ? '' : 'collapsed'}`}>
        <div style={{ padding: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.75rem', borderBottom: '1px solid var(--border-color)', height: '60px', boxSizing: 'border-box' }}>
          <span style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Live Automation View</span>
          <button style={{ marginLeft: 'auto', background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }} onClick={() => setIsRightSidebarOpen(false)}>
            <X size={18} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, overflowY: 'auto', padding: '1.25rem', gap: '1.25rem' }}>
          {/* Chromium Screenshot Viewport */}
          <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', minHeight: '260px', background: '#000' }}>
            <div style={{ borderBottom: '1px solid var(--border-color)', padding: '0.5rem 0.75rem', fontSize: '0.75rem', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between' }}>
              <span>Viewport Screen</span>
              {progress.total > 0 && <span style={{ color: 'var(--color-cyan)' }}>Job {progress.current + 1}/{progress.total}</span>}
            </div>
            <div style={{ flexGrow: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0.5rem', minHeight: '200px' }}>
              {currentScreenshot ? (
                <img src={currentScreenshot} alt="Live Chromium automation viewport" style={{ maxWidth: '100%', maxHeight: '100%', borderRadius: '4px' }} />
              ) : (
                <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                  <Loader2 size={24} style={{ animation: agentStatus === 'running' ? 'spin 2s linear infinite' : 'none', margin: '0 auto 0.5rem' }} />
                  <span>{agentStatus === 'running' ? 'Waiting for screenshot stream...' : 'Chromium output is currently inactive.'}</span>
                </div>
              )}
            </div>
          </div>

          {/* Terminal Console Logs */}
          <div className="glass-panel" style={{ flexGrow: 1, minHeight: '220px', padding: '1rem', display: 'flex', flexDirection: 'column', background: 'rgba(5, 7, 12, 0.98)', border: '1px solid rgba(0, 242, 254, 0.1)' }}>
            <div style={{ borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '0.5rem', marginBottom: '0.5rem', fontSize: '0.75rem', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between' }}>
              <span>Console Outputs</span>
              <span style={{ color: agentStatus === 'running' ? 'var(--color-cyan)' : agentStatus === 'paused' ? 'var(--color-warning)' : 'var(--text-muted)' }}>
                {agentStatus.toUpperCase()}
              </span>
            </div>
            <div style={{ flexGrow: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.35rem', fontFamily: 'monospace', fontSize: '0.8rem', color: '#a7f3d0' }}>
              {agentLogs.length === 0 && <div style={{ color: 'var(--text-muted)' }}>No logs loaded. Launch a job query to view.</div>}
              {agentLogs.map((log, i) => (
                <div key={i}>
                  <span style={{ color: 'var(--text-muted)', marginRight: '0.4rem' }}>[{log.time}]</span>
                  <span>{log.text}</span>
                </div>
              ))}
              <div ref={terminalEndRef} />
            </div>
          </div>

          {/* Action Decision Form Overlay (when paused) */}
          {pendingQuestion && (
            <div className="glass-panel pulse-glow" style={{ padding: '1.25rem', border: '1px solid var(--color-warning)', background: 'rgba(245, 158, 11, 0.05)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--color-warning)', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.5rem' }}>
                <AlertCircle size={14} /> Decision Needed
              </div>
              <p style={{ margin: '0 0 0.75rem 0', fontWeight: 500, fontSize: '0.9rem' }}>{pendingQuestion.label}</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {pendingQuestion.type === 'select' ? (
                  <select value={userAnswer} onChange={(e) => setUserAnswer(e.target.value)}>
                    <option value="">Select option</option>
                    {pendingQuestion.options.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                  </select>
                ) : pendingQuestion.type === 'checkbox' || pendingQuestion.type === 'radio' ? (
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button className={`btn-secondary ${userAnswer === 'Yes' ? 'active' : ''}`} style={{ flexGrow: 1 }} onClick={() => setUserAnswer('Yes')}>Yes</button>
                    <button className={`btn-secondary ${userAnswer === 'No' ? 'active' : ''}`} style={{ flexGrow: 1 }} onClick={() => setUserAnswer('No')}>No</button>
                  </div>
                ) : (
                  <input type="text" value={userAnswer} onChange={(e) => setUserAnswer(e.target.value)} placeholder="Type answer..." />
                )}
                <button onClick={submitUserResponse} className="btn-primary" style={{ background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)', alignSelf: 'flex-end', marginTop: '0.25rem', padding: '0.4rem 0.8rem', fontSize: '0.8rem' }}>
                  <Send size={12} color="#000" /> Submit
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Welcome popup modal overlay */}
      {showWelcomePopup && (
        <div className="modal-backdrop">
          <div className="modal-content" style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h3>🎉 Setup Completed Successfully!</h3>
              <button className="modal-close-btn" onClick={() => setShowWelcomePopup(false)}><X size={16} /></button>
            </div>
            <div className="modal-body" style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <p style={{ margin: 0, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                Welcome to ApplyPilot AI! You can now start searching and applying to jobs autonomously.
              </p>
              <div style={{ background: 'rgba(255, 255, 255, 0.02)', padding: '1rem', borderRadius: '12px', border: '1px solid var(--border-color)', textAlign: 'left', fontSize: '0.85rem' }}>
                <strong style={{ color: 'var(--color-cyan)' }}>💡 Pro Tip: Customizing memory</strong>
                <p style={{ margin: '0.25rem 0 0 0', color: 'var(--text-secondary)' }}>
                  You can specify additional requirements, salary expectations, or career preferences directly in this chat window to update AI Career Chat's memory (e.g. <i>"I want remote jobs only"</i> or <i>"my expected CTC is 10 LPA"</i>).
                </p>
              </div>
              <button className="btn-primary" style={{ alignSelf: 'center', marginTop: '0.5rem' }} onClick={() => setShowWelcomePopup(false)}>
                Awesome, Let's Chat!
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Secondary overlays/Modals */}
      {activeModal === 'dashboard' && (
        <div className="modal-backdrop" onClick={() => setActiveModal(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Dashboard Overview</h3>
              <button className="modal-close-btn" onClick={() => setActiveModal(null)}><X size={16}/></button>
            </div>
            <div className="modal-body">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1.25rem', marginBottom: '2rem' }}>
                <div className="glass-panel" style={{ padding: '1.25rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', marginBottom: '0.5rem', fontSize: '0.85rem' }}>
                    <span>Total Applied</span>
                    <Briefcase size={16} color="var(--color-violet)" />
                  </div>
                  <div style={{ fontSize: '2rem', fontWeight: 700, fontFamily: 'var(--font-display)' }}>
                    {applications.filter(a => a.status === 'Applied').length}
                  </div>
                </div>
                <div className="glass-panel" style={{ padding: '1.25rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', marginBottom: '0.5rem', fontSize: '0.85rem' }}>
                    <span>Action Needed</span>
                    <AlertCircle size={16} color="var(--color-warning)" />
                  </div>
                  <div style={{ fontSize: '2rem', fontWeight: 700, fontFamily: 'var(--font-display)', color: 'var(--color-warning)' }}>
                    {agentStatus === 'paused' ? 1 : 0}
                  </div>
                </div>
                <div className="glass-panel" style={{ padding: '1.25rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', marginBottom: '0.5rem', fontSize: '0.85rem' }}>
                    <span>Failed Submissions</span>
                    <XCircle size={16} color="var(--color-danger)" />
                  </div>
                  <div style={{ fontSize: '2rem', fontWeight: 700, fontFamily: 'var(--font-display)', color: 'var(--color-danger)' }}>
                    {applications.filter(a => a.status === 'Failed').length}
                  </div>
                </div>
              </div>

              <div className="glass-panel" style={{ padding: '1.5rem' }}>
                <h4 style={{ margin: '0 0 1rem 0', fontFamily: 'var(--font-display)' }}>Recent Automated Applications</h4>
                {applications.length === 0 ? (
                  <p style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.9rem', margin: '1rem 0' }}>No applications yet.</p>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                      <thead>
                        <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}>
                          <th style={{ padding: '0.5rem', textAlign: 'left' }}>Company</th>
                          <th style={{ padding: '0.5rem', textAlign: 'left' }}>Role</th>
                          <th style={{ padding: '0.5rem', textAlign: 'left' }}>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {applications.slice(0, 5).map(app => (
                          <tr key={app.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.02)' }}>
                            <td style={{ padding: '0.75rem 0.5rem', fontWeight: 500 }}>{app.company}</td>
                            <td style={{ padding: '0.75rem 0.5rem', color: 'var(--text-secondary)' }}>{app.job_title}</td>
                            <td style={{ padding: '0.75rem 0.5rem' }}>
                              <span style={{ color: app.status === 'Applied' ? 'var(--color-success)' : 'var(--color-warning)' }}>{app.status}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeModal === 'profile' && (
        <div className="modal-backdrop" onClick={() => setActiveModal(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>User Profile Details</h3>
              <button className="modal-close-btn" onClick={() => setActiveModal(null)}><X size={16}/></button>
            </div>
            <div className="modal-body">
              <form onSubmit={handleProfileSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem' }}>
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Full Name</label>
                    <input type="text" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} required />
                  </div>
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Email Address</label>
                    <input type="email" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} required />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem' }}>
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Phone Number</label>
                    <input type="tel" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} required />
                  </div>
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Location</label>
                    <input type="text" value={profile.location} onChange={(e) => setProfile({ ...profile, location: e.target.value })} required />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem' }}>
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>GitHub Profile</label>
                    <input type="text" value={profile.github} onChange={(e) => setProfile({ ...profile, github: e.target.value })} />
                  </div>
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>LinkedIn Profile</label>
                    <input type="text" value={profile.linkedin} onChange={(e) => setProfile({ ...profile, linkedin: e.target.value })} />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Resume Upload (PDF Only)</label>
                  <div style={{ border: '1px dashed var(--border-color)', borderRadius: '8px', padding: '1.5rem', textAlign: 'center', cursor: 'pointer', background: 'rgba(255,255,255,0.01)' }} onClick={() => document.getElementById('modal-resume-input').click()}>
                    <input type="file" id="modal-resume-input" accept=".pdf" style={{ display: 'none' }} onChange={(e) => setResumeFile(e.target.files[0])} />
                    <UploadCloud size={24} color="var(--text-secondary)" style={{ marginBottom: '0.25rem' }} />
                    {resumeFile ? <p style={{ margin: 0, fontWeight: 500, color: 'var(--color-cyan)' }}>{resumeFile.name}</p> : <p style={{ margin: 0, color: 'var(--text-secondary)' }}>Click to upload new resume</p>}
                    {profile.resume_path && <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.7rem', color: 'var(--text-muted)' }}>Current: {profile.resume_path.split('\\').pop().split('/').pop()}</p>}
                  </div>
                </div>

                {isParsingResume && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--color-cyan)', fontSize: '0.85rem' }}>
                    <Loader2 size={14} className="pulse-glow" style={{ animation: 'spin 1s linear infinite' }} />
                    <span>Parsing resume details using Qwen3...</span>
                  </div>
                )}
                {saveProfileSuccess && <div style={{ color: 'var(--color-success)', fontSize: '0.85rem' }}>Profile saved!</div>}

                <button type="submit" className="btn-primary" style={{ alignSelf: 'flex-start' }} disabled={isParsingResume}>
                  Save changes
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {activeModal === 'preferences' && (
        <div className="modal-backdrop" onClick={() => setActiveModal(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Memory & Screening Preferences</h3>
              <button className="modal-close-btn" onClick={() => setActiveModal(null)}><X size={16}/></button>
            </div>
            <div className="modal-body">
              <form onSubmit={handleAddPreference} style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-end', marginBottom: '1.5rem' }}>
                <div style={{ flexGrow: 1 }}>
                  <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Key</label>
                  <input type="text" value={newKey} onChange={(e) => setNewKey(e.target.value)} placeholder="e.g. expected_salary" required />
                </div>
                <div style={{ flexGrow: 1 }}>
                  <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Value</label>
                  <input type="text" value={newValue} onChange={(e) => setNewValue(e.target.value)} placeholder="e.g. $90,000" required />
                </div>
                <button type="submit" className="btn-primary" style={{ height: '38px', padding: '0 1rem' }}>Add</button>
              </form>

              <div className="glass-panel" style={{ padding: '1.25rem' }}>
                <h4 style={{ margin: '0 0 1rem 0', fontFamily: 'var(--font-display)' }}>SQLite Memory Store</h4>
                {Object.keys(preferences).length === 0 ? (
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', margin: 0, textAlign: 'center' }}>Memory store empty. Chat to add keys.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: '300px', overflowY: 'auto' }}>
                    {Object.entries(preferences).map(([key, val]) => (
                      <div key={key} style={{ display: 'flex', justifySelf: 'stretch', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255,255,255,0.01)', padding: '0.5rem 1rem', borderRadius: '6px', border: '1px solid var(--border-color)', fontSize: '0.85rem' }}>
                        <div>
                          <code style={{ color: 'var(--color-cyan)', fontWeight: 600 }}>{key}</code>
                          <div style={{ marginTop: '0.1rem' }}>{val}</div>
                        </div>
                        <button type="button" onClick={() => handleDeletePreference(key)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--color-danger)' }}>
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeModal === 'tracker' && (
        <div className="modal-backdrop" onClick={() => setActiveModal(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Job Tracker & Application History</h3>
              <button className="modal-close-btn" onClick={() => setActiveModal(null)}><X size={16}/></button>
            </div>
            <div className="modal-body">
              {applications.length === 0 ? (
                <p style={{ textAlign: 'center', color: 'var(--text-muted)', margin: '3rem 0' }}>No jobs applied to yet. Run your pilot first!</p>
              ) : (
                <div style={{ overflowX: 'auto', maxHeight: '60vh' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}>
                        <th style={{ padding: '0.5rem', textAlign: 'left' }}>Company</th>
                        <th style={{ padding: '0.5rem', textAlign: 'left' }}>Job Title</th>
                        <th style={{ padding: '0.5rem', textAlign: 'left' }}>Status</th>
                        <th style={{ padding: '0.5rem', textAlign: 'left' }}>Link</th>
                        <th style={{ padding: '0.5rem', textAlign: 'left' }}>Receipt</th>
                      </tr>
                    </thead>
                    <tbody>
                      {applications.map(app => (
                        <tr key={app.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.02)' }}>
                          <td style={{ padding: '0.75rem 0.5rem', fontWeight: 600 }}>{app.company}</td>
                          <td style={{ padding: '0.75rem 0.5rem', color: 'var(--text-secondary)' }}>{app.job_title}</td>
                          <td style={{ padding: '0.75rem 0.5rem' }}>
                            <span style={{ color: app.status === 'Applied' ? 'var(--color-success)' : 'var(--color-warning)' }}>{app.status}</span>
                          </td>
                          <td style={{ padding: '0.75rem 0.5rem' }}>
                            <a href={app.job_url} target="_blank" rel="noreferrer" style={{ color: 'var(--color-cyan)', textDecoration: 'none' }}>View Link</a>
                          </td>
                          <td style={{ padding: '0.75rem 0.5rem' }}>
                            <button className="btn-secondary" style={{ padding: '0.2rem 0.5rem', fontSize: '0.75rem' }} onClick={() => setViewingScreenshot(`/static/screenshots/success_${app.id - 1}.png`)}>
                              <Eye size={12} /> View
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Lightbox screenshot viewer modal */}
      {viewingScreenshot && (
        <div className="modal-backdrop" style={{ zIndex: 1000 }} onClick={() => setViewingScreenshot(null)}>
          <div style={{ position: 'relative', maxWidth: '80%', maxHeight: '80%' }} onClick={(e) => e.stopPropagation()}>
            <img src={viewingScreenshot} alt="Job submit screenshot" style={{ maxWidth: '100%', maxHeight: '100%', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)' }} onError={(e) => {
              e.target.src = "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=600";
            }} />
            <button style={{ position: 'absolute', top: '-2rem', right: 0, background: 'none', border: 'none', color: '#fff', fontSize: '1.25rem', cursor: 'pointer' }} onClick={() => setViewingScreenshot(null)}>
              [Close ×]
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
