import os
import re
import urllib.parse
from playwright.sync_api import sync_playwright

SCREENSHOT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static", "screenshots")
os.makedirs(SCREENSHOT_DIR, exist_ok=True)

import requests

def extract_search_terms(prompt: str) -> dict:
    import re
    prompt_lower = prompt.lower()
    
    # 1. Experience detection
    experience = ""
    for exp_kw in ["fresher", "intern", "junior", "senior", "entry level", "mid level", "lead", "principal", "graduate", "entry-level"]:
        if exp_kw in prompt_lower:
            experience = exp_kw
            break
            
    # 2. Location detection: look for "in <city>", "at <city>", "near <city>"
    location = ""
    # Match words after in/at/near up to for/jobs/careers/apply or end of string
    loc_match = re.search(r'\b(?:in|at|near)\s+([a-zA-Z\s,]+?)(?:\s+for\s+|\s+jobs?\b|\s+careers?\b|\s+apply\b|$)', prompt, re.IGNORECASE)
    if loc_match:
        location = loc_match.group(1).strip()
    
    # 3. Clean role
    clean = prompt
    clean = re.sub(r'(?i)\bapply\s+for\s+', ' ', clean)
    clean = re.sub(r'(?i)\bjobs?\b', ' ', clean)
    clean = re.sub(r'(?i)\bcareers?\b', ' ', clean)
    if location:
        clean = re.sub(r'(?i)\b(?:in|at|near)\s+' + re.escape(location), ' ', clean)
    if experience:
        clean = re.sub(r'(?i)\b' + re.escape(experience) + r'\b', ' ', clean)
        
    clean = re.sub(r'\s+', ' ', clean).strip()
    
    return {
        "role": clean,
        "location": location,
        "experience": experience
    }

def search_jobs(role: str, location: str = "", skills: list = None) -> list:
    """
    Search for job application pages using DuckDuckGo via headed Playwright browser to evade bot blocks.
    Uses multi-query search to find listings on LinkedIn, Indeed, Wellfound, Lever, Greenhouse, Ashby, and company career pages.
    Extracts and decodes DuckDuckGo redirect URLs, ensuring no results are skipped.
    """
    from backend.agent import browser_session
    from backend.database import get_profile, get_preferences
    import urllib.parse
    import time
    import random
    
    # 1. Extract search terms from role prompt and enrich using stored profile/preferences
    parsed = extract_search_terms(role)
    role_kw = parsed["role"]
    loc_kw = parsed["location"]
    exp_kw = parsed["experience"]
    
    profile = get_profile()
    prefs = get_preferences()
    
    if not loc_kw:
        loc_kw = profile.get("location") or prefs.get("location") or ""
        
    if not exp_kw:
        exp_kw = prefs.get("experience_level") or prefs.get("years_of_experience") or ""
        
    # 2. Formulate 3 distinct search queries targeting various platforms and jobs
    queries = []
    
    terms = [role_kw]
    if loc_kw:
        terms.append(loc_kw)
    if exp_kw:
        terms.append(exp_kw)
        
    base_phrase = " ".join(terms)
    
    # General career & job post queries (no quotes around everything)
    queries.append(f"{base_phrase} apply jobs")
    queries.append(f"{base_phrase} site:lever.co OR site:greenhouse.io OR site:ashbyhq.com")
    queries.append(f"{base_phrase} site:linkedin.com/jobs/view OR site:indeed.com OR site:wellfound.com/jobs")
    
    print(f"Browser job researcher running {len(queries)} queries:")
    for i, q in enumerate(queries):
        print(f"  Query {i+1}: {q}")
        
    # Ensure browser session is active
    browser_session.start(headless=False)
    page = browser_session.page
    
    all_links = []
    
    for q in queries:
        try:
            print(f"Researching query: {q}")
            encoded_query = urllib.parse.quote(q)
            search_url = f"https://html.duckduckgo.com/html/?q={encoded_query}"
            
            page.goto(search_url)
            page.wait_for_timeout(random.uniform(2000, 3000))
            
            # Extract search results
            links = page.evaluate("""() => {
                let urls = [];
                let elems = document.querySelectorAll('a.result__url, .result__title a');
                for (let el of elems) {
                    if (el.href && !urls.includes(el.href)) {
                        urls.push(el.href);
                    }
                }
                return urls;
            }""")
            
            if not links:
                # Fallback to standard DuckDuckGo search page
                search_url = f"https://duckduckgo.com/?q={encoded_query}"
                page.goto(search_url)
                page.wait_for_timeout(random.uniform(4000, 5000))
                links = page.evaluate("""() => {
                    let urls = [];
                    let elems = document.querySelectorAll('a[data-testid="result-title-a"], a.result__url, h2 a');
                    for (let el of elems) {
                        if (el.href && !urls.includes(el.href)) {
                            urls.push(el.href);
                        }
                    }
                    return urls;
                }""")
                
            print(f"Scraper found {len(links)} links for query: '{q}'")
            for url in links:
                if url not in all_links:
                    all_links.append(url)
                    
            # Humanized delay between queries
            time.sleep(random.uniform(1.5, 3.0))
        except Exception as e:
            print(f"Error scraping query '{q}': {e}")
            
    # 3. Decode and extract target URLs from DuckDuckGo redirects
    decoded_links = []
    for url in all_links:
        if "duckduckgo.com/l/?uddg=" in url or "duckduckgo.com/y.js" in url:
            try:
                parsed_url = urllib.parse.urlparse(url)
                query_params = urllib.parse.parse_qs(parsed_url.query)
                if "uddg" in query_params:
                    target = query_params["uddg"][0]
                    decoded_links.append(target)
                elif "u3" in query_params:
                    target = query_params["u3"][0]
                    decoded_links.append(target)
                else:
                    # Fallback to look for any query value starting with http
                    found_url = False
                    for val_list in query_params.values():
                        if val_list and val_list[0].startswith("http"):
                            decoded_links.append(val_list[0])
                            found_url = True
                            break
                    if not found_url:
                        decoded_links.append(url)
            except Exception as e:
                print(f"Failed to decode DDG redirect {url}: {e}")
                decoded_links.append(url)
        else:
            decoded_links.append(url)
            
    # 4. Filter and parse decoded links
    jobs = []
    for url in decoded_links:
        url_lower = url.lower()
        
        # Skip search engines, blogs, or references
        skip_domains = [
            "duckduckgo.com", "google.com", "yahoo.com", "wikipedia.org", 
            "youtube.com", "github.com/trending", "medium.com", 
            "stackoverflow.com", "w3schools.com", "geeksforgeeks.org",
            "support.google.com", "github.com/features"
        ]
        if any(domain in url_lower for domain in skip_domains):
            continue
            
        # Check if URL represents a job posting or application page
        is_job = any(kw in url_lower for kw in [
            "lever.co", "greenhouse.io", "linkedin.com/jobs", "indeed.com", 
            "wellfound.com", "ashbyhq.com", "workday.com", "bamboohr.com", 
            "apply", "jobs", "careers", "career", "recruiting", "job"
        ])
        
        if is_job:
            company = "Unknown"
            job_title = role_kw.title()
            
            try:
                if "lever.co" in url_lower:
                    parts = url.split("jobs.lever.co/")
                    if len(parts) > 1:
                        company = parts[1].split("/")[0].capitalize()
                elif "greenhouse.io" in url_lower:
                    parts = url.split("boards.greenhouse.io/")
                    if len(parts) > 1:
                        company = parts[1].split("/")[0].capitalize()
                elif "linkedin.com" in url_lower:
                    company = "LinkedIn"
                    m = re.search(r'-at-([^/-\d]+)', url)
                    if m:
                        company = m.group(1).replace("-", " ").title()
                elif "indeed.com" in url_lower:
                    company = "Indeed"
                elif "wellfound.com" in url_lower:
                    company = "Wellfound"
                    m = re.search(r'-at-([^/-\d]+)', url)
                    if m:
                        company = m.group(1).replace("-", " ").title()
                else:
                    parsed_uri = urllib.parse.urlparse(url)
                    domain = parsed_uri.netloc.replace("www.", "")
                    company = domain.split(".")[0].capitalize()
            except Exception:
                pass
                
            if not any(j["url"] == url for j in jobs):
                jobs.append({
                    "company": company,
                    "job_title": job_title,
                    "url": url,
                    "snippet": f"Discovered job posting at {company}."
                })
                
    # Limit to top 15 results
    jobs = jobs[:15]
    return jobs

def extract_form_inputs(page) -> list:
    """
    Analyzes the current page DOM and extracts form inputs, textareas, and select elements,
    mapping their labels, types, and selectors for AI processing.
    """
    inputs = []
    
    # 1. Text Inputs, Textareas, Selects
    # Selector for all interactive inputs
    elements = page.query_selector_all("input:not([type='hidden']):not([type='submit']):not([type='button']), textarea, select")
    
    for elem in elements:
        try:
            if not elem.is_visible():
                continue
            elem_id = elem.get_attribute("id")
            name = elem.get_attribute("name")
            type_attr = elem.get_attribute("type") or elem.evaluate("el => el.tagName.toLowerCase()")
            placeholder = elem.get_attribute("placeholder") or ""
            required = elem.get_attribute("required") is not None
            
            # Find associated label
            label_text = ""
            if elem_id:
                label_elem = page.query_selector(f"label[for='{elem_id}']")
                if label_elem:
                    label_text = label_elem.inner_text().strip()
            if not label_text:
                # Try finding closest parent label or heading or text
                label_text = elem.evaluate("""el => {
                    // Try getting label via aria-labelledby
                    let labelledby = el.getAttribute('aria-labelledby');
                    if (labelledby) {
                        let lblEl = document.getElementById(labelledby);
                        if (lblEl && lblEl.innerText.trim()) return lblEl.innerText.trim();
                    }

                    // Try getting aria-label
                    let ariaLabel = el.getAttribute('aria-label');
                    if (ariaLabel && ariaLabel.trim()) return ariaLabel.trim();

                    // Helper to check if class name contains "label"
                    const hasLabelClass = (el) => {
                        if (!el.className || typeof el.className !== 'string') return false;
                        return el.className.toLowerCase().includes('label');
                    };

                    // 1. If el is nested inside a label element
                    let parentLabel = el.closest('label');
                    if (parentLabel && parentLabel.innerText.trim()) return parentLabel.innerText.trim();

                    // 2. Check for preceding siblings of the element that are labels/headings
                    let prev = el.previousElementSibling;
                    while (prev) {
                        if (prev.tagName === 'LABEL' || prev.tagName.startsWith('H') || hasLabelClass(prev)) {
                            if (prev.innerText.trim()) return prev.innerText.trim();
                        }
                        prev = prev.previousElementSibling;
                    }

                    // 3. Search up the tree for parent wrappers, check their siblings or local labels
                    let parent = el.parentElement;
                    let depth = 0;
                    while (parent && depth < 3) {
                        // Check preceding siblings of this parent wrapper
                        let pPrev = parent.previousElementSibling;
                        while (pPrev) {
                            if (pPrev.tagName === 'LABEL' || hasLabelClass(pPrev) || pPrev.tagName.startsWith('H')) {
                                if (pPrev.innerText.trim()) return pPrev.innerText.trim();
                            }
                            let nestedLbl = Array.from(pPrev.querySelectorAll('*')).find(x => 
                                x.tagName === 'LABEL' || hasLabelClass(x)
                            );
                            if (nestedLbl && nestedLbl.innerText.trim()) {
                                return nestedLbl.innerText.trim();
                            }
                            pPrev = pPrev.previousElementSibling;
                        }
                        
                        // Check if there is a label inside this parent wrapper (make sure it's not the whole form)
                        let localLbl = Array.from(parent.querySelectorAll('*')).find(x => 
                            x !== el && (x.tagName === 'LABEL' || hasLabelClass(x))
                        );
                        if (localLbl && localLbl.innerText.trim()) {
                            return localLbl.innerText.trim();
                        }

                        parent = parent.parentElement;
                        depth++;
                    }

                    return '';
                }""").strip()

            
            if not label_text:
                label_text = placeholder or name or elem_id or "Field"
            
            # Clean label text (e.g. remove asterisks, newlines)
            label_text = re.sub(r'\s*\*\s*$', '', label_text) # remove * at end
            label_text = label_text.replace('\n', ' ').strip()
            
            # Identify selector
            # Try to build a unique selector
            selector = ""
            if elem_id:
                selector = f"#{elem_id}"
            elif name:
                selector = f"[name='{name}']"
            else:
                # Use tag and index or unique locator
                selector = f"{type_attr}" # Fallback
                
            # Handle Select Options
            options = []
            if type_attr == "select":
                option_elems = elem.query_selector_all("option")
                options = [opt.inner_text().strip() for opt in option_elems if opt.get_attribute("value") != ""]
            
            inputs.append({
                "label": label_text,
                "type": type_attr,
                "required": required,
                "selector": selector,
                "name": name,
                "placeholder": placeholder,
                "options": options
            })
        except Exception as e:
            print(f"Error parsing form element: {e}")
            
    return inputs

def capture_screenshot(page, name="current") -> str:
    """Takes a screenshot of the page and saves it. Returns the path."""
    path = os.path.join(SCREENSHOT_DIR, f"{name}.png")
    page.screenshot(path=path)
    return path

from typing import Optional

def detect_captcha(page) -> Optional[str]:
    """
    Checks if a CAPTCHA is present on the page and visible.
    Returns 'recaptcha', 'hcaptcha', 'turnstile', or None.
    """
    try:
        # Check reCAPTCHA elements
        recaptcha_locs = page.locator("iframe[src*='recaptcha/api2'], iframe[src*='recaptcha/enterprise'], .g-recaptcha")
        for i in range(recaptcha_locs.count()):
            loc = recaptcha_locs.nth(i)
            if loc.is_visible():
                box = loc.bounding_box()
                if box and box["width"] > 50 and box["height"] > 50:
                    return "recaptcha"
                
        # Check hCaptcha elements
        hcaptcha_locs = page.locator("iframe[src*='hcaptcha.com'], .h-captcha")
        for i in range(hcaptcha_locs.count()):
            loc = hcaptcha_locs.nth(i)
            if loc.is_visible():
                box = loc.bounding_box()
                if box and box["width"] > 50 and box["height"] > 50:
                    return "hcaptcha"
                
        # Check Cloudflare Turnstile
        turnstile_locs = page.locator("iframe[src*='challenges.cloudflare.com'], .cf-turnstile")
        for i in range(turnstile_locs.count()):
            loc = turnstile_locs.nth(i)
            if loc.is_visible():
                box = loc.bounding_box()
                if box and box["width"] > 50 and box["height"] > 50:
                    return "turnstile"
    except Exception as e:
        print(f"Error checking CAPTCHA presence: {e}")
    return None

def extract_captcha_sitekey(page) -> Optional[str]:
    """
    Attempts to extract the CAPTCHA sitekey from the page DOM.
    """
    try:
        sitekey = page.evaluate("""() => {
            // Check data-sitekey attribute on containers
            let el = document.querySelector('.g-recaptcha, .h-captcha, .cf-turnstile, [data-sitekey]');
            if (el && el.getAttribute('data-sitekey')) {
                return el.getAttribute('data-sitekey');
            }
            
            // Check iframes
            let iframes = document.querySelectorAll('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="challenges.cloudflare.com"]');
            for (let iframe of iframes) {
                try {
                    let url = new URL(iframe.src);
                    let k = url.searchParams.get('k') || url.searchParams.get('sitekey') || url.searchParams.get('pk');
                    if (k) return k;
                } catch(e) {}
            }
            return null;
        }""")
        return sitekey
    except Exception as e:
        print(f"Error extracting CAPTCHA sitekey: {e}")
        return None

def is_captcha_solved(page) -> bool:
    """
    Checks if the CAPTCHA on the page has already been solved.
    """
    try:
        solved = page.evaluate("""() => {
            let r = document.getElementById('g-recaptcha-response') || document.querySelector('[name="g-recaptcha-response"]');
            if (r && r.value && r.value.trim().length > 0) return true;
            
            let h = document.getElementById('h-captcha-response') || document.querySelector('[name="h-captcha-response"]');
            if (h && h.value && h.value.trim().length > 0) return true;
            
            let cf = document.querySelector('[name="cf-turnstile-response"]');
            if (cf && cf.value && cf.value.trim().length > 0) return true;
            
            return false;
        }""")
        return bool(solved)
    except Exception:
        return False

def extract_interactive_elements(page) -> list:
    """
    Extracts all visible inputs, selects, textareas, buttons, and links.
    Injects a temporary unique 'data-applypilot-id' attribute to ensure 100% click/type accuracy.
    """
    js_code = """
    () => {
        let items = [];
        let index = 0;
        
        function isVisible(el) {
            if (!el) return false;
            let rect = el.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) return false;
            let style = window.getComputedStyle(el);
            if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
            return true;
        }

        function isIrrelevant(el) {
            let parent = el.parentElement;
            let depth = 0;
            while (parent && depth < 8) {
                let tag = parent.tagName.toLowerCase();
                if (tag === 'header' || tag === 'footer' || tag === 'nav') return true;
                
                let id = parent.id || '';
                let className = parent.className || '';
                if (typeof className !== 'string') className = '';
                
                let nameStr = (id + ' ' + className).toLowerCase();
                
                // Exclude headers, footers, menus, and search filters
                if (nameStr.includes('header') || nameStr.includes('footer') || nameStr.includes('nav') || nameStr.includes('menu')) {
                    return true;
                }
                
                // Exclude search filter dropdowns and search boxes (but keep job application modal!)
                if ((nameStr.includes('filter') || nameStr.includes('facet') || nameStr.includes('search-box')) && !nameStr.includes('easy-apply')) {
                    return true;
                }
                
                parent = parent.parentElement;
                depth++;
            }
            return false;
        }

        // Clear any previous attributes
        document.querySelectorAll('[data-applypilot-id]').forEach(el => el.removeAttribute('data-applypilot-id'));

        // 1. Collect inputs, textareas, selects
        let inputs = document.querySelectorAll("input:not([type='hidden']):not([type='submit']):not([type='button']), textarea, select");
        for (let el of inputs) {
            if (!isVisible(el)) continue;
            if (isIrrelevant(el)) continue;
            
            let labelText = '';
            let id = el.getAttribute('id');
            if (id) {
                let lbl = document.querySelector(`label[for='${id}']`);
                if (lbl && lbl.innerText.trim()) labelText = lbl.innerText.trim();
            }
            if (!labelText) {
                let ariaLabel = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby');
                if (ariaLabel && ariaLabel.trim()) {
                    labelText = ariaLabel.trim();
                }
            }
            if (!labelText) {
                let parentLabel = el.closest('label');
                if (parentLabel && parentLabel.innerText.trim()) labelText = parentLabel.innerText.trim();
            }
            if (!labelText) {
                let placeholder = el.getAttribute('placeholder');
                if (placeholder && placeholder.trim()) labelText = placeholder.trim();
            }
            if (!labelText) {
                let name = el.getAttribute('name');
                if (name && name.trim()) labelText = name.trim();
            }
            if (!labelText) {
                labelText = 'Field';
            }
            
            labelText = labelText.replace(/\\s*\\*+\\s*$/, '').replace(/\\n/g, ' ').trim();
            
            let typeAttr = el.getAttribute('type') || el.tagName.toLowerCase();
            let options = [];
            if (el.tagName.toLowerCase() === 'select') {
                let optElems = el.querySelectorAll('option');
                options = Array.from(optElems).map(o => o.innerText.trim()).filter(o => o !== '');
            }
            
            el.setAttribute('data-applypilot-id', index);
            
            items.push({
                id: index,
                type: typeAttr,
                label: labelText,
                required: el.hasAttribute('required') || labelText.toLowerCase().includes('required') || labelText.includes('*'),
                selector: `[data-applypilot-id='${index}']`,
                value: el.value || '',
                options: options
            });
            index++;
        }
        
        // 2. Collect buttons, role="button", and links
        let buttons = document.querySelectorAll("button, [role='button'], a");
        let actionableKeywords = /apply|submit|continue|next|agree|accept|proceed|ok|allow|confirm|yes|no|upload|attach|sign in|login|log in|close|dismiss|cancel|done|save/i;
        let jobKeywords = /developer|engineer|designer|manager|intern|analyst|programmer|specialist|lead|role|position|jobs?|careers?/i;
        
        for (let el of buttons) {
            if (!isVisible(el)) continue;
            if (el.hasAttribute('data-applypilot-id')) continue;
            if (isIrrelevant(el)) continue;
            
            let text = el.innerText.trim();
            if (!text) {
                let img = el.querySelector('img');
                if (img && img.getAttribute('alt')) {
                    text = img.getAttribute('alt').trim();
                }
            }
            if (!text) continue;
            if (text.length > 120) continue; // Ignore very long items
            
            let tag = el.tagName.toLowerCase();
            let href = el.getAttribute('href') || '';
            let className = el.className || '';
            let idAttr = el.id || '';
            let nameAttr = el.getAttribute('name') || '';
            let ariaLabel = el.getAttribute('aria-label') || '';
            
            let textAndAttrs = (text + " " + className + " " + idAttr + " " + href + " " + nameAttr + " " + ariaLabel).toLowerCase();
            
            let isActionable = actionableKeywords.test(textAndAttrs);
            let isJobCard = tag === 'a' && jobKeywords.test(textAndAttrs);
            
            if (!isActionable && !isJobCard) {
                continue;
            }
            
            el.setAttribute('data-applypilot-id', index);
            
            items.push({
                id: index,
                type: 'button',
                label: text.replace(/\\n/g, ' ').trim(),
                selector: `[data-applypilot-id='${index}']`,
                value: '',
                required: false
            });
            index++;
        }
        
        return items;
    }
    """
    try:
        return page.evaluate(js_code)
    except Exception as e:
        print(f"Error extracting interactive elements: {e}")
        return []



