// content_script.js
// Attempts to select the original audio track in the YouTube player UI.

// Preferred words indicating the original/default track:
const GOOD_WORDS = [
  "original",
];

// Utility: case-insensitive contains any from list
function containsAnyCI(text, arr) {
  if (!text) return false;
  const lower = text.toLowerCase();
  return arr.some(w => lower.includes(w.toLowerCase()));
}

function matchesGoodPrefer(text) {
  return containsAnyCI(text, GOOD_WORDS);
}


// Wait helper (polling)
function waitFor(conditionFn, interval = 250, timeout = 5000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    (function check() {
      try {
        const res = conditionFn();
        if (res) return resolve(res);
      } catch (e) { /* ignore */ }
      if (Date.now() - start > timeout) return reject(new Error('timeout'));
      setTimeout(check, interval);
    })();
  });
}

// Click helper (dispatches mouse event)
function clickElement(el) {
  if (!el) return;
  el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }));
  el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, view: window }));
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
}

// Find the settings button
function getSettingsButton() {
  // YouTube player settings button
  return document.querySelector('.ytp-settings-button');
}

// Given a settings panel, find menu items (returns array)
function getSettingsMenuItems(panelRoot) {
  if (!panelRoot) panelRoot = document.querySelector('.ytp-panel');
  if (!panelRoot) return [];
  return Array.from(panelRoot.querySelectorAll('.ytp-menuitem')).filter(Boolean);
}

// Find the top-level "Audio track" or "Audio" menu item
function findAudioMenuItem() {
  const items = getSettingsMenuItems();
  console.log(items)
  for (const it of items) {
    const text = it.textContent?.trim() || '';
    // Heuristics: look for "Audio track" or "Audio" but avoid "Audio quality"
    if (/audio track/i.test(text) || (/audio/i.test(text) && !/quality/i.test(text))) {
      return it;
    }
  }
  return null;
}

// When inside audio menu, find candidate track elements (menu items)
function getAudioTrackItems() {
  // Audio submenu reuses same .ytp-panel structure; get currently visible menu panel (last visible)
  const panels = Array.from(document.querySelectorAll('.ytp-panel'));
  // last panel is usually the submenu
  const panel = panels[panels.length - 1];
  if (!panel) return [];
  return Array.from(panel.querySelectorAll('.ytp-menuitem')).filter(Boolean);
}

// Select best audio track from items
function chooseAudioTrackItem(items) {
  if (!items || items.length === 0) return null;

  // Build candidate list with labels
  const candidates = items.map(it => {
    const label = it.textContent?.trim() || '';
    return { el: it, label };
  });

  // 1) Prefer explicitly "original" or "default"
  for (const c of candidates) {
    if (matchesGoodPrefer(c.label)) return c.el;
  }

  // 3) Fallback: choose first item
  return candidates[0].el;
}

// Close settings panel (click the settings button again to toggle)
function closeSettings() {
  const btn = getSettingsButton();
  if (btn) clickElement(btn);
}

// Main routine: open settings, drill to Audio menu, choose track, close settings
async function ensureOriginalAudio() {
  try {
    const settingsBtn = getSettingsButton();
    if (!settingsBtn) return false;

    // Open settings panel
    clickElement(settingsBtn);

    // Wait for panel to appear
    await waitFor(() => document.querySelector('.ytp-panel'), 100, 3000).catch(() => null);

    // Find audio menu item
    const audioMenuItem = findAudioMenuItem();
    if (!audioMenuItem) {
      // nothing to do — close settings
      closeSettings();
      return false;
    }

    // Open audio submenu
    clickElement(audioMenuItem);

    // Wait for audio submenu items
    const items = await waitFor(() => {
      const list = getAudioTrackItems();
      return list.length ? list : null;
    }, 150, 3000).catch(() => null);

    if (!items || items.length === 0) {
      closeSettings();
      return false;
    }

    // Choose the best audio track
    const pick = chooseAudioTrackItem(items);
    if (!pick) {
      closeSettings();
      return false;
    }

    // Click the selected track
    clickElement(pick);

    // Close settings to finish
    closeSettings();
    console.debug('[yt-original-audio] selected track:', pick.textContent?.trim());
    return true;
  } catch (err) {
    console.warn('[yt-original-audio] error in ensureOriginalAudio', err);
    try { closeSettings(); } catch(e){/*ignore*/}
    return false;
  }
}


// Run when player appears or when a new video loads
function setupAutoSelect() {
  // Avoid multiple observers
  if (window.__yt_original_audio_setup) return;
  window.__yt_original_audio_setup = true;

  ensureOriginalAudio();
}

// Kick off
(function init() {
  // Only run on top-level frames
  if (window.top !== window) return;
  setupAutoSelect();
})();
