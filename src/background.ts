// Chrome and Edge open the side panel from the toolbar icon. Firefox has no chrome.sidePanel;
// its manifest declares sidebar_action instead, so the icon toggles the sidebar there.
const firefoxSidebar = (globalThis as { browser?: { sidebarAction?: { toggle(): Promise<void> } } }).browser?.sidebarAction;
if (chrome.sidePanel) chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);
else if (firefoxSidebar) chrome.action.onClicked.addListener(() => { firefoxSidebar.toggle().catch(console.error); });
chrome.runtime.onInstalled.addListener(() => {
  // Firefox has no setAccessLevel: content scripts there can read storage.local.
  chrome.storage.session.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(console.error);
  chrome.storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(console.error);
});
