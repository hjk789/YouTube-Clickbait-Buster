isChrome = typeof browser == "undefined"

if (isChrome)
    browser = chrome

browser.runtime.onMessage.addListener((msg, sender, sendResponse) =>
{
    if (msg.from == 'YCB-Content')
    {
        fetch(msg.url, (msg.data ? { method: "POST", body: msg.data } : {}) ).then(response => response.text()).then(text => sendResponse(text))

        return true
    }
})
