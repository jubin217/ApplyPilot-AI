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
  MessageSquare
} from 'lucide-react';

function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  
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
    { role: 'assistant', content: 'Hi there! I am Comet AI, your career assistant. Tell me about your background, current projects, skills, or job search criteria, and I will automatically build your profile memory!' }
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

    const tryFetchAll = async () => {
      if (!profileFetched) {
        try {
          const res = await fetch('/api/profile');
          if (res.ok) {
            const data = await res.json();
            setProfile(data);
            profileFetched = true;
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

      if (!profileFetched || !prefsFetched || !appsFetched) {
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

  const startAgent = async () => {
    setAgentLogs([]);
    setCurrentScreenshot(null);
    setPendingQuestion(null);
    setAgentStatus('running');
    setProgress({ current: 0, total: 0 });

    try {
      const res = await fetch('/api/agent/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query })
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

  return (
    <div className="layout-container">
      {/* Sidebar Navigation */}
      <aside className="glass-panel" style={{ margin: '1rem', padding: '1.5rem', display: 'flex', flexDirection: 'column', height: 'calc(100vh - 2rem)', boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '2.5rem' }}>
          <div style={{ background: 'linear-gradient(135deg, #00f2fe 0%, #7f00ff 100%)', width: '36px', height: '36px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: 'var(--glow-shadow)' }}>
            <Bot size={20} color="#000" />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.25rem', fontFamily: 'var(--font-display)', fontWeight: 700 }} className="gradient-text">ApplyPilot AI</h1>
            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Autonomous Job Agent</span>
          </div>
        </div>

        <nav style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', flexGrow: 1 }}>
          <button className={`nav-link ${activeTab === 'dashboard' ? 'active' : ''}`} onClick={() => setActiveTab('dashboard')}>
            <LayoutDashboard size={18} /> Dashboard
          </button>
          <button className={`nav-link ${activeTab === 'profile' ? 'active' : ''}`} onClick={() => setActiveTab('profile')}>
            <User size={18} /> Profile Details
          </button>
          <button className={`nav-link ${activeTab === 'preferences' ? 'active' : ''}`} onClick={() => setActiveTab('preferences')}>
            <HeartHandshake size={18} /> Memory & Preference
          </button>
          <button className={`nav-link ${activeTab === 'chat' ? 'active' : ''}`} onClick={() => setActiveTab('chat')}>
            <MessageSquare size={18} /> AI Career Chat
          </button>
          <button className={`nav-link ${activeTab === 'agent' ? 'active' : ''}`} onClick={() => setActiveTab('agent')}>
            <Bot size={18} /> Launch Agent
          </button>
          <button className={`nav-link ${activeTab === 'tracker' ? 'active' : ''}`} onClick={() => setActiveTab('tracker')}>
            <History size={18} /> Job Tracker
          </button>
        </nav>

        {/* Ollama Status Indicator */}
        <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1rem', marginTop: 'auto', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem' }}>
          <span style={{ display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'var(--color-success)', boxShadow: '0 0 8px var(--color-success)' }}></span>
          <span style={{ color: 'var(--text-secondary)' }}>Ollama: qwen3:8b</span>
        </div>
      </aside>

      {/* Main Panel Content */}
      <main className="main-content">
        {activeTab === 'dashboard' && (
          <div>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', marginBottom: '0.25rem' }}>Dashboard Overview</h2>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem', marginTop: 0 }}>Monitor your automated job application stats in real time.</p>

            {/* Metric Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1.5rem', marginBottom: '2.5rem' }}>
              <div className="glass-panel" style={{ padding: '1.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  <span>Total Applied</span>
                  <Briefcase size={20} color="var(--color-violet)" />
                </div>
                <div style={{ fontSize: '2.25rem', fontWeight: 700, fontFamily: 'var(--font-display)' }}>
                  {applications.filter(a => a.status === 'Applied').length}
                </div>
              </div>
              <div className="glass-panel" style={{ padding: '1.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  <span>Action Needed</span>
                  <AlertCircle size={20} color="var(--color-warning)" />
                </div>
                <div style={{ fontSize: '2.25rem', fontWeight: 700, fontFamily: 'var(--font-display)', color: 'var(--color-warning)' }}>
                  {agentStatus === 'paused' ? 1 : 0}
                </div>
              </div>
              <div className="glass-panel" style={{ padding: '1.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  <span>Failed Submissions</span>
                  <XCircle size={20} color="var(--color-danger)" />
                </div>
                <div style={{ fontSize: '2.25rem', fontWeight: 700, fontFamily: 'var(--font-display)', color: 'var(--color-danger)' }}>
                  {applications.filter(a => a.status === 'Failed').length}
                </div>
              </div>
            </div>

            {/* Recent Submissions */}
            <div className="glass-panel" style={{ padding: '2rem' }}>
              <h3 style={{ margin: '0 0 1.5rem 0', fontFamily: 'var(--font-display)', fontSize: '1.25rem' }}>Recent Automated Submissions</h3>
              {applications.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '3rem 0', color: 'var(--text-secondary)' }}>
                  No jobs applied to yet. Run your first agent query under "Launch Agent"!
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                        <th style={{ padding: '0.75rem 1rem' }}>Company</th>
                        <th style={{ padding: '0.75rem 1rem' }}>Role</th>
                        <th style={{ padding: '0.75rem 1rem' }}>Status</th>
                        <th style={{ padding: '0.75rem 1rem' }}>Applied Date</th>
                        <th style={{ padding: '0.75rem 1rem' }}>Receipt</th>
                      </tr>
                    </thead>
                    <tbody>
                      {applications.slice(0, 5).map((app) => (
                        <tr key={app.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.03)', fontSize: '0.95rem' }}>
                          <td style={{ padding: '1rem', fontWeight: 500 }}>{app.company}</td>
                          <td style={{ padding: '1rem', color: 'var(--text-secondary)' }}>{app.job_title}</td>
                          <td style={{ padding: '1rem' }}>
                            <span style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.25rem',
                              padding: '0.25rem 0.5rem',
                              borderRadius: '4px',
                              fontSize: '0.75rem',
                              fontWeight: 600,
                              background: app.status === 'Applied' ? 'rgba(16, 185, 129, 0.1)' : 'rgba(245, 158, 11, 0.1)',
                              color: app.status === 'Applied' ? 'var(--color-success)' : 'var(--color-warning)',
                              border: `1px solid ${app.status === 'Applied' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(245, 158, 11, 0.2)'}`
                            }}>
                              {app.status === 'Applied' ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
                              {app.status}
                            </span>
                          </td>
                          <td style={{ padding: '1rem', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                            {new Date(app.applied_at).toLocaleString()}
                          </td>
                          <td style={{ padding: '1rem' }}>
                            <a href={app.job_url} target="_blank" rel="noreferrer" style={{ color: 'var(--color-cyan)', display: 'flex', alignItems: 'center', gap: '0.25rem', textDecoration: 'none', fontSize: '0.85rem' }}>
                              View URL <ExternalLink size={12} />
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'profile' && (
          <div style={{ maxWidth: '800px' }}>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', marginBottom: '0.25rem' }}>User Profile Setup</h2>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem', marginTop: 0 }}>Configure personal details and upload a PDF resume. ApplyPilot parses details automatically using Qwen3.</p>

            <form onSubmit={handleProfileSubmit} className="glass-panel" style={{ padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
                <div>
                  <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Full Name</label>
                  <input type="text" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} placeholder="e.g. John Doe" required />
                </div>
                <div>
                  <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Email Address</label>
                  <input type="email" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} placeholder="e.g. john@example.com" required />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
                <div>
                  <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Phone Number</label>
                  <input type="tel" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} placeholder="e.g. +91 98765 43210" required />
                </div>
                <div>
                  <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Location</label>
                  <input type="text" value={profile.location} onChange={(e) => setProfile({ ...profile, location: e.target.value })} placeholder="e.g. Bangalore, India" required />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
                <div>
                  <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>GitHub Profile</label>
                  <input type="text" value={profile.github} onChange={(e) => setProfile({ ...profile, github: e.target.value })} placeholder="e.g. https://github.com/johndoe" />
                </div>
                <div>
                  <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>LinkedIn Profile</label>
                  <input type="text" value={profile.linkedin} onChange={(e) => setProfile({ ...profile, linkedin: e.target.value })} placeholder="e.g. https://linkedin.com/in/johndoe" />
                </div>
              </div>

              {/* Resume File Upload Box */}
              <div>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Resume Upload (PDF Only)</label>
                <div style={{ border: '2px dashed var(--border-color)', borderRadius: '12px', padding: '2rem', textAlign: 'center', cursor: 'pointer', background: 'rgba(255,255,255,0.01)', transition: 'border-color 0.2s' }} onClick={() => document.getElementById('resume-input').click()}>
                  <input type="file" id="resume-input" accept=".pdf" style={{ display: 'none' }} onChange={(e) => setResumeFile(e.target.files[0])} />
                  <UploadCloud size={32} color="var(--text-secondary)" style={{ marginBottom: '0.5rem' }} />
                  {resumeFile ? (
                    <p style={{ margin: 0, fontWeight: 500, color: 'var(--color-cyan)' }}>Selected: {resumeFile.name}</p>
                  ) : (
                    <p style={{ margin: 0, color: 'var(--text-secondary)' }}>Click to select or drag and drop your PDF resume</p>
                  )}
                  {profile.resume_path && (
                    <p style={{ margin: '0.5rem 0 0 0', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      Current resume saved: {profile.resume_path.split('\\').pop().split('/').pop()}
                    </p>
                  )}
                </div>
              </div>

              {isParsingResume && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--color-cyan)', fontSize: '0.9rem' }}>
                  <Loader2 size={16} className="pulse-glow" style={{ animation: 'spin 1s linear infinite' }} />
                  <span>Qwen3 is extracting profile information from resume PDF...</span>
                </div>
              )}

              {saveProfileSuccess && (
                <div style={{ color: 'var(--color-success)', fontSize: '0.9rem' }}>
                  Profile updated successfully!
                </div>
              )}

              <button type="submit" className="btn-primary" style={{ alignSelf: 'flex-start', marginTop: '1rem' }} disabled={isParsingResume}>
                Save & Parse Resume
              </button>
            </form>
          </div>
        )}

        {activeTab === 'preferences' && (
          <div style={{ maxWidth: '800px' }}>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', marginBottom: '0.25rem' }}>Memory & Preferences</h2>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem', marginTop: 0 }}>Persistent memory variables are automatically read by the agent to answer screening questions.</p>

            {/* Add Preference Form */}
            <form onSubmit={handleAddPreference} className="glass-panel" style={{ padding: '1.5rem', display: 'flex', gap: '1rem', alignItems: 'flex-end', marginBottom: '2rem' }}>
              <div style={{ flexGrow: 1 }}>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Question Key / Label</label>
                <input type="text" value={newKey} onChange={(e) => setNewKey(e.target.value)} placeholder="e.g. expected_ctc, willing_to_relocate" required />
              </div>
              <div style={{ flexGrow: 1 }}>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Answer Value</label>
                <input type="text" value={newValue} onChange={(e) => setNewValue(e.target.value)} placeholder="e.g. 6 LPA, Yes" required />
              </div>
              <button type="submit" className="btn-primary" style={{ height: '42px', padding: '0 1.5rem', display: 'flex', alignItems: 'center' }}>
                <Plus size={16} /> Add Key
              </button>
            </form>

            {/* Preferences Table */}
            <div className="glass-panel" style={{ padding: '2rem' }}>
              <h3 style={{ margin: '0 0 1.5rem 0', fontFamily: 'var(--font-display)', fontSize: '1.25rem' }}>Stored SQLite Preferences</h3>
              {Object.keys(preferences).length === 0 ? (
                <p style={{ color: 'var(--text-secondary)', margin: 0, textAlign: 'center', padding: '2rem' }}>No preferences in memory. Fill them here or wait for the agent to prompt you during run.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {Object.entries(preferences).map(([key, val]) => (
                    <div key={key} style={{ display: 'flex', justifySelf: 'stretch', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255,255,255,0.02)', padding: '0.75rem 1.25rem', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                      <div>
                        <code style={{ color: 'var(--color-cyan)', fontWeight: 600, fontSize: '0.9rem' }}>{key}</code>
                        <div style={{ fontSize: '0.95rem', marginTop: '0.25rem' }}>{val}</div>
                      </div>
                      <button onClick={() => handleDeletePreference(key)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--color-danger)', padding: '0.25rem' }}>
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'agent' && (
          <div>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', marginBottom: '0.25rem' }}>Autonomous Agent Console</h2>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem', marginTop: 0 }}>Input your targeted role and location, launch the pilot, and watch it apply autonomously.</p>

            {/* Launcher Box */}
            <div className="glass-panel" style={{ padding: '1.5rem', display: 'flex', gap: '1rem', alignItems: 'center', marginBottom: '2rem' }}>
              <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. Apply for frontend React jobs in Bangalore" disabled={agentStatus === 'running' || agentStatus === 'paused'} style={{ flexGrow: 1 }} />
              {agentStatus === 'running' || agentStatus === 'paused' ? (
                <button className="btn-secondary" onClick={stopAgent} style={{ color: 'var(--color-danger)', borderColor: 'rgba(239, 68, 68, 0.3)', background: 'rgba(239, 68, 68, 0.05)' }}>
                  <Square size={16} fill="var(--color-danger)" /> Abort Agent
                </button>
              ) : (
                <button className="btn-primary" onClick={startAgent}>
                  <Play size={16} fill="#000" /> Launch Pilot
                </button>
              )}
            </div>

            {/* Dashboard Split View: Logs + Browser Viewport */}
            <div style={{ display: 'grid', gridTemplateColumns: '450px 1fr', gap: '1.5rem', height: 'calc(100vh - 280px)', minHeight: '450px' }}>
              
              {/* Left Column: Console Logs & Input Prompt */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', height: '100%' }}>
                
                {/* 1. Terminal Console Log */}
                <div className="glass-panel" style={{ flexGrow: 1, padding: '1rem', display: 'flex', flexDirection: 'column', background: 'rgba(5, 7, 12, 0.95)', border: '1px solid rgba(0, 242, 254, 0.1)', overflow: 'hidden' }}>
                  <div style={{ borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '0.5rem', marginBottom: '0.5rem', fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>AGENT STATE TERMINAL</span>
                    <span style={{ color: agentStatus === 'running' ? 'var(--color-cyan)' : agentStatus === 'paused' ? 'var(--color-warning)' : 'var(--text-muted)' }}>
                      ● {agentStatus.toUpperCase()}
                    </span>
                  </div>
                  <div style={{ flexGrow: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.4rem', fontFamily: 'monospace', fontSize: '0.85rem', color: '#a7f3d0' }}>
                    {agentLogs.length === 0 && (
                      <div style={{ color: 'var(--text-muted)' }}>Idle. Click Launch Pilot to trigger browser automation.</div>
                    )}
                    {agentLogs.map((log, i) => (
                      <div key={i} style={{ lineBreak: 'anywhere' }}>
                        <span style={{ color: 'var(--text-muted)', marginRight: '0.5rem' }}>[{log.time}]</span>
                        <span>{log.text}</span>
                      </div>
                    ))}
                    <div ref={terminalEndRef} />
                  </div>
                </div>

                {/* 2. Interactive Input Panel (If Paused) */}
                {pendingQuestion && (
                  <div className="glass-panel pulse-glow" style={{ padding: '1.5rem', border: '1px solid var(--color-warning)', background: 'rgba(245, 158, 11, 0.05)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--color-warning)', fontWeight: 600, fontSize: '0.9rem', marginBottom: '0.5rem' }}>
                      <AlertCircle size={16} /> User Decision Needed
                    </div>
                    <p style={{ margin: '0 0 1rem 0', fontWeight: 500, fontSize: '0.95rem' }}>
                      {pendingQuestion.label}
                    </p>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                      {pendingQuestion.type === 'select' ? (
                        <select value={userAnswer} onChange={(e) => setUserAnswer(e.target.value)}>
                          <option value="">Select an option</option>
                          {pendingQuestion.options.map(opt => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      ) : pendingQuestion.type === 'checkbox' || pendingQuestion.type === 'radio' ? (
                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                          <button className={`btn-secondary ${userAnswer === 'Yes' ? 'active' : ''}`} style={{ flexGrow: 1 }} onClick={() => setUserAnswer('Yes')}>Yes</button>
                          <button className={`btn-secondary ${userAnswer === 'No' ? 'active' : ''}`} style={{ flexGrow: 1 }} onClick={() => setUserAnswer('No')}>No</button>
                        </div>
                      ) : (
                        <input type="text" value={userAnswer} onChange={(e) => setUserAnswer(e.target.value)} placeholder="Type your answer here..." />
                      )}

                      {pendingQuestion.draft && (
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                          AI Draft (confidence {(pendingQuestion.confidence * 100).toFixed(0)}%): <i>{pendingQuestion.draft}</i>
                        </div>
                      )}

                      <button onClick={submitUserResponse} className="btn-primary" style={{ background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)', alignSelf: 'flex-end', marginTop: '0.5rem' }}>
                        <Send size={14} color="#000" /> Submit Answer
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Right Column: Live Browser Screenshot Viewport */}
              <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                <div style={{ borderBottom: '1px solid var(--border-color)', padding: '0.75rem 1rem', fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>LIVE BROWSER AUTOMATION VIEWPORT</span>
                  {progress.total > 0 && (
                    <span style={{ fontWeight: 600, color: 'var(--color-cyan)' }}>
                      Applying: Job {progress.current + 1} of {progress.total}
                    </span>
                  )}
                </div>
                <div style={{ flexGrow: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.4)', padding: '1rem', position: 'relative' }}>
                  {currentScreenshot ? (
                    <img src={currentScreenshot} alt="Live viewport" style={{ maxWidth: '100%', maxHeight: '100%', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.08)', boxShadow: '0 4px 20px rgba(0,0,0,0.5)' }} />
                  ) : (
                    <div style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                      <Loader2 size={32} className="pulse-glow" style={{ animation: agentStatus === 'running' ? 'spin 2s linear infinite' : 'none', margin: '0 auto 1rem' }} />
                      <span>{agentStatus === 'running' ? 'Waiting for first browser action...' : 'Launch Pilot to see headed chromium screenshot streams.'}</span>
                    </div>
                  )}
                </div>
              </div>

            </div>
          </div>
        )}

        {activeTab === 'tracker' && (
          <div>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', marginBottom: '0.25rem' }}>Job Application History</h2>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem', marginTop: 0 }}>Review the status and logs of all jobs submitted by ApplyPilot AI.</p>

            <div className="glass-panel" style={{ padding: '2rem' }}>
              {applications.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '3rem 0', color: 'var(--text-secondary)' }}>
                  No jobs applied to yet. Run your first agent query under "Launch Agent"!
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                        <th style={{ padding: '0.75rem 1rem' }}>Company</th>
                        <th style={{ padding: '0.75rem 1rem' }}>Job Title</th>
                        <th style={{ padding: '0.75rem 1rem' }}>Status</th>
                        <th style={{ padding: '0.75rem 1rem' }}>Applied At</th>
                        <th style={{ padding: '0.75rem 1rem' }}>Source</th>
                        <th style={{ padding: '0.75rem 1rem' }}>Form Screenshot</th>
                      </tr>
                    </thead>
                    <tbody>
                      {applications.map((app) => (
                        <tr key={app.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.03)', fontSize: '0.95rem' }}>
                          <td style={{ padding: '1rem', fontWeight: 600 }}>{app.company}</td>
                          <td style={{ padding: '1rem', color: 'var(--text-secondary)' }}>{app.job_title}</td>
                          <td style={{ padding: '1rem' }}>
                            <span style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.25rem',
                              padding: '0.25rem 0.5rem',
                              borderRadius: '4px',
                              fontSize: '0.75rem',
                              fontWeight: 600,
                              background: app.status === 'Applied' ? 'rgba(16, 185, 129, 0.1)' : 'rgba(245, 158, 11, 0.1)',
                              color: app.status === 'Applied' ? 'var(--color-success)' : 'var(--color-warning)',
                              border: `1px solid ${app.status === 'Applied' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(245, 158, 11, 0.2)'}`
                            }}>
                              {app.status}
                            </span>
                          </td>
                          <td style={{ padding: '1rem', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                            {new Date(app.applied_at).toLocaleString()}
                          </td>
                          <td style={{ padding: '1rem' }}>
                            <a href={app.job_url} target="_blank" rel="noreferrer" style={{ color: 'var(--color-cyan)', display: 'flex', alignItems: 'center', gap: '0.25rem', textDecoration: 'none', fontSize: '0.85rem' }}>
                              View Listing <ExternalLink size={12} />
                            </a>
                          </td>
                          <td style={{ padding: '1rem' }}>
                            <button className="btn-secondary" style={{ padding: '0.4rem 0.75rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }} onClick={() => setViewingScreenshot(`/static/screenshots/success_${app.id - 1}.png`)}>
                              <Eye size={12} /> View Screen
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
        )}

        {activeTab === 'chat' && (
          <div>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', marginBottom: '0.25rem' }}>AI Career Chat (Comet AI)</h2>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem', marginTop: 0 }}>
              Chat with Comet AI to describe your profile details, current projects, and experience. The AI will extract relevant preferences and save them in SQLite.
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: '1.5rem', height: 'calc(100vh - 250px)', minHeight: '450px' }}>
              
              {/* Chat View */}
              <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: '1rem', overflow: 'hidden' }}>
                <div style={{ flexGrow: 1, overflowY: 'auto', padding: '0.5rem', display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1rem' }}>
                  {chatHistory.map((msg, i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start' }}>
                      <div style={{
                        maxWidth: '75%',
                        padding: '0.75rem 1rem',
                        borderRadius: '12px',
                        fontSize: '0.95rem',
                        lineBreak: 'anywhere',
                        background: msg.role === 'user' ? 'rgba(0, 242, 254, 0.15)' : 'rgba(255, 255, 255, 0.05)',
                        border: msg.role === 'user' ? '1px solid rgba(0, 242, 254, 0.3)' : '1px solid var(--border-color)',
                        color: msg.role === 'user' ? '#fff' : 'var(--text-secondary)'
                      }}>
                        <strong>{msg.role === 'user' ? 'You' : 'Comet AI'}:</strong>
                        <div style={{ marginTop: '0.25rem', whiteSpace: 'pre-wrap' }}>{msg.content}</div>
                      </div>
                    </div>
                  ))}
                  {isSendingChat && (
                    <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
                      <div style={{ background: 'rgba(255, 255, 255, 0.03)', padding: '0.75rem 1rem', borderRadius: '12px', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                        <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />
                        <span>Comet is analyzing your text and updating memory...</span>
                      </div>
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>

                {/* Quick Prompts Container */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
                  <button className="btn-secondary" style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }} onClick={() => setChatInput("I am currently working on a React-based CRM app using Tailwind and GraphQL.")} disabled={isSendingChat}>
                    Describe CRM project
                  </button>
                  <button className="btn-secondary" style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }} onClick={() => setChatInput("I am willing to relocate and expect a salary of 8 LPA.")} disabled={isSendingChat}>
                    Describe CTC & Relocation
                  </button>
                  <button className="btn-secondary" style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }} onClick={() => setChatInput("I have 2 years of experience as a junior software engineer.")} disabled={isSendingChat}>
                    Describe experience
                  </button>
                </div>

                <form onSubmit={handleSendChat} style={{ display: 'flex', gap: '0.75rem' }}>
                  <input type="text" value={chatInput} onChange={(e) => setChatInput(e.target.value)} placeholder="Tell Comet AI about your scenario, skills, or projects..." disabled={isSendingChat} style={{ flexGrow: 1 }} />
                  <button type="submit" className="btn-primary" disabled={isSendingChat || !chatInput.trim()} style={{ padding: '0 1.5rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                    <Send size={16} /> Send
                  </button>
                </form>
              </div>

              {/* Sidebar Memory Card */}
              <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: '1.5rem', overflow: 'hidden' }}>
                <h3 style={{ margin: '0 0 1rem 0', fontFamily: 'var(--font-display)', fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <HeartHandshake size={18} color="var(--color-cyan)" /> Extracted Memory
                </h3>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
                  These values were dynamically parsed and saved to SQLite for automatic form matching.
                </p>

                <div style={{ flexGrow: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {Object.keys(preferences).length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '2rem 0', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                      No memory keys extracted yet. Start typing details in the chat!
                    </div>
                  ) : (
                    Object.entries(preferences).map(([key, val]) => (
                      <div key={key} style={{ background: 'rgba(255,255,255,0.01)', padding: '0.6rem 0.8rem', borderRadius: '6px', border: '1px solid var(--border-color)', fontSize: '0.85rem' }}>
                        <div style={{ color: 'var(--color-cyan)', fontWeight: 600, fontSize: '0.75rem', marginBottom: '0.15rem' }}>{key}</div>
                        <div style={{ color: 'var(--text-secondary)', lineBreak: 'anywhere' }}>{val}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>

            </div>
          </div>
        )}
      </main>

      {/* Lightbox Screenshot Modal */}
      {viewingScreenshot && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }} onClick={() => setViewingScreenshot(null)}>
          <div style={{ position: 'relative', maxWidth: '85%', maxHeight: '85%' }} onClick={(e) => e.stopPropagation()}>
            <img src={viewingScreenshot} alt="Form screenshot receipt" style={{ maxWidth: '100%', maxHeight: '100%', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)' }} onError={(e) => {
              e.target.src = "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=600"; // Fallback beautiful gradient
            }} />
            <button style={{ position: 'absolute', top: '-2rem', right: 0, background: 'none', border: 'none', color: '#fff', fontSize: '1.25rem', cursor: 'pointer' }} onClick={() => setViewingScreenshot(null)}>
              Close [×]
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
