if (typeof browser == "undefined")
    var browser = chrome

// Requests made by the background carry the extension's own origin, which YouTube's API refuses.
// This rule makes only those tab-less requests look like they come from youtube.com.
browser.declarativeNetRequest.updateSessionRules(
{
    removeRuleIds: [1],
    addRules: [{
        id: 1,
        priority: 1,
        action:
        {
            type: "modifyHeaders",
            requestHeaders: [
                { header: "Origin",  operation: "set", value: "https://www.youtube.com" },
                { header: "Referer", operation: "set", value: "https://www.youtube.com/" }
            ]
        },
        condition:
        {
            urlFilter: "||www.youtube.com/youtubei/v1/",
            resourceTypes: ["xmlhttprequest"],
            tabIds: [-1]
        }
    }]
})

browser.runtime.onMessage.addListener((msg, sender, sendResponse) =>
{
    if (msg.from == 'YCB-Content')
    {
        fetch(msg.url, { ...(msg.credentials ? { credentials: msg.credentials } : {}), ...(msg.data ? { method: "POST", body: msg.data } : {}) })
            .then(response => response.text())
            .then(text => sendResponse(text))
            .catch(() => sendResponse(""))                  // Without this, a network failure leaves the content script waiting forever.

        return true
    }
})