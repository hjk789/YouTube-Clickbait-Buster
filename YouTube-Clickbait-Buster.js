// Name            YouTube Clickbait-Buster
// Description     Check whether it's worth watching a video before actually clicking on it, by peeking its frames, audio transcription, description, synopsis, summary, comments, channel, viewing the thumbnail in full-size and displaying the full title.
// Author          BLBC (github.com/hjk789, addons.mozilla.org/user/10772492)
// Homepage        https://github.com/hjk789/YouTube-Clickbait-Buster

/*

******************** LICENSE ********************

- You can view the code, download copies to your devices, install, run, use the features and uninstall this software.
- You can modify your downloaded copy as you like.
- You can rate and review this project.
- You can only do actions expressly allowed in this license. Any other action not mentioned in this license is forbidden, including, but not limited to, redistribution.
- Feel free to refer to YouTube Clickbait-Buster, just make sure to include a link to this project's repository homepage (https://github.com/hjk789/YouTube-Clickbait-Buster). This is recommended over linking to an extension store, as the person who clicks the link will be able to choose the extension store they will install from.

Copyright (c) 2022+ BLBC (github.com/hjk789)

*************************************************

*/

if (typeof browser == "undefined")
    var browser = chrome

let selectedVideoURL, continuationToken//, selectedVideoEll
const isMobile = location.hostname.includes("youtube") && !location.hostname.includes("www")
let isMenuReady = false, hasSpace
let response, lastVideoUrl, isVideoPage
let isCtrlHeld = false
let commentsVisitorData, commentsVideoId
const MAX_AUTO_LOADED_REPLIES = 8                                            // The default of the "Replies to auto-load per comment" setting.
const aiSummaryCache = new Map()                                              // Full AI summaries already generated, by video URL. Each request makes YouTube generate a new answer, so they're not repeated.



/* Add some internal functions to the code */
extendFunctions()


/* Remove the popups when the page is clicked */
{
    document.body.addEventListener("click", function()
    {
        const ids = ["storyboard","highresThumbnail","transcriptContainer","channelViewportContainer","commentsContainer", "descriptionBackdrop"]

        for (let i=0; i < ids.length; i++)
        {
            const element = document.getElementById(ids[i])

            if (element)  element.remove()
        }

        //if (isVideoPage)
            burgerMenu.style.visibility = "hidden"
        //else
            //floatingBurgerMenu.style.visibility = "hidden"

        hasSpace = undefined
    })
}


/* Create the menu buttons */
{
    const elementName = isMobile ? "button" : "div"
    const backgroundColor = location.hostname.includes("youtube.com") ? "var(--yt-spec-brand-background-solid, "+ getComputedStyle(document.documentElement).backgroundColor +")" : "#fff"               // This CSS variable holds the background color of either the light theme or dark theme, whatever is the current
                                                                                                                                                                                                           // one. But it's only available on desktop, on mobile the color need to be taken from the root element's CSS.
    var viewStoryboardButton = createElement(elementName,
    {
        id: "viewStoryboardButton",
        className: "menu-item-button",
        style: !isMobile ? "background-color: var(--yt-spec-brand-background-solid); font-size: 14px; padding: 10px 15px 9px 16px; cursor: pointer; min-width: max-content; color: var(--paper-listbox-color);" : "",
        innerHTML: "Peek frames",
        onclick: async function()
        {
            event.stopPropagation()

            document.body.click()     // Dismiss the menu.

            if (selectedVideoURL != lastVideoUrl)
            {
                response = await makeRequest(selectedVideoURL)//.then((response)=>
                lastVideoUrl = selectedVideoURL
            }

            const fullStoryboardURL = response.match(/"playerStoryboardSpecRenderer":.+?"(https.+?)",/)

            if (!fullStoryboardURL || fullStoryboardURL[1].includes("googleadservices"))                // It can happen sometimes that the storyboard provided is of the ad, instead of the video itself.
            {                                                                                           // But this seems to only happen on videos that don't have a storyboard available anyway.
                alert("Storyboard not available for this video or there was a server error.")

                return
            }

            const urlSplit = fullStoryboardURL[1].split("|")
            let mode = urlSplit[3] ? 3 : 1                                  // YouTube provides 2 modes of storyboards: one with 25 frames per chunk and another one with 60 frames per chunk. I've choose the former mode,
                                                                            // as in the second one the frames are too tiny to see anything. But in short videos with less than 30 seconds, only the latter is available.
            if (!urlSplit[mode])                                            // There's also a third mode, videos that have only one mode and ongoing lives storyboards, but I couldn't find any way to make them work.
            {
                alert("Storyboard not available for this video yet! Try again some hours later.")

                return
            }

            const storyboardId = urlSplit[mode].replace(/.+#rs/, "&sigh=rs")

            const storyboardContainer = document.body.createElement("div",
            {
                id: "storyboard",
                style: "position: fixed; z-index: 9999; display: grid; width: min-content; max-width: 100.3vw; overflow-y: inherit; background-color: white; margin: auto; top: 0px; left: 0px; right: 0px;",
                contentEditable: !isMobile,                             // Make the storyboards container focusable on the desktop layout. From all the other methods to achieve this, this is the only one that works reliably.
                onmousedown: function() {
                    window.getSelection().removeAllRanges()             // Because contentEditable is true, the storyboards become selectable. This prevents that by immediately deselecting them.
                }
            })
            storyboardContainer.style.maxHeight = isMobile ? "91.4vh" : "100vh"


            if (mode == 3)  mode--

            let num = 0

            const videoLength = +response.match(/"lengthSeconds":"(\d+)","ownerProfileUrl/)[1]
            const secondsGap = videoLength <= 120 ? 1 : videoLength <= 300 ? 2 : videoLength < 900 ? 5 : 10                     // Depending on the video length, YouTube takes snapshots with different time spaces.

            createStoryboardImg(num, storyboardContainer, urlSplit, storyboardId, mode, videoLength, secondsGap)
        }
    })

    var viewTranscriptButton = createElement(elementName,
    {
        className: viewStoryboardButton.className,
        style: viewStoryboardButton.style.cssText,
        innerHTML: "Peek transcript",
        onclick: async function()
        {
            event.stopPropagation()

            document.body.click()     // Dismiss the menu.

            if (selectedVideoURL != lastVideoUrl)
            {
                response = await makeRequest(selectedVideoURL)
                lastVideoUrl = selectedVideoURL
            }

            const videoId = selectedVideoURL.split(/v=|shorts[/]|youtu\.be[/]/)[1]?.split(/&|\?/)[0]
            const panelParams = findKeyDeep(getInitialData(response), "getTranscriptEndpoint")?.params                  // The transcript that YouTube shows in the video's page is loaded by a different request, which doesn't need the captions token.
            const steps = []                                                                                           // What happened in each step, to show if the transcript can't be loaded.
            const transcriptObj = await getCaptionTracks(response, videoId, steps) || { captionTracks: [], translationLanguages: [] }

            if (!transcriptObj.captionTracks.length && !panelParams)
            {
                alert("Transcript not available for this video!")

                return
            }

            const transcriptContainer = document.body.createElement("div",
            {
                id: "transcriptContainer",
                style: "position: fixed; z-index: 9999; background-color: " + backgroundColor + "; color: var(--paper-listbox-color); font-size: 15px;" +
                        "width: max-content; max-width: 92vw; overflow: auto scroll; top: 0; left: 0; right: 0; margin: auto; padding: 10px;",
                onclick: ()=>event.stopPropagation()
            })
            transcriptContainer.style.maxHeight = isMobile ? "90vh" : "98vh"

            const transcriptLanguageLabel = transcriptContainer.createElement("div",
            {
                innerText: "Transcript language: ",
                style: "margin-bottom: 5px; width: max-content;"
            })

            const transcriptLanguageDropdown = transcriptLanguageLabel.createElement("select",
            {
                style: "background-color: " + backgroundColor + "; color: var(--paper-listbox-color); border: 1px solid lightgray; border-radius: 5px; padding: 3px;",
                onchange: ()=>buildTranscriptUrlAndLoad()
            })

            for (let i=0; i < transcriptObj.captionTracks.length; i++)
            {
                const option = transcriptLanguageDropdown.createElement("option",
                {
                   innerText: textOf(transcriptObj.captionTracks[i].name),
                   value: transcriptObj.captionTracks[i].languageCode
                })
            }

            transcriptLanguageDropdown.value = YCBsettings.preferredTranscriptLanguage

            if (YCBsettings.preferredTranscriptLanguage && !transcriptLanguageDropdown.value)
                transcriptLanguageDropdown.value = YCBsettings.preferredTranscriptLanguage.split("-")[0]

            if (!transcriptLanguageDropdown.value)
            {
                const tracks = transcriptObj.captionTracks

                if (tracks.length > 1)
                {
                    const indices = transcriptObj.audioTracks?.[0]?.captionTrackIndices || tracks.map((track, i) => i)           // Not every response has the audio tracks. Then, all the tracks are considered.
                    const index = indices[indices.length-1]
                    const autogen = tracks[index]

                    if (autogen?.vssId?.[0] == "a")
                    {
                        const a = autogen.vssId.split(".")[1]

                        if (tracks[index+1]?.vssId?.includes(a))
                            transcriptLanguageDropdown.value = tracks[index+1].languageCode
                        else if (tracks[index-1])
                            transcriptLanguageDropdown.value = tracks[index-1].languageCode
                        else
                            transcriptLanguageDropdown.value = tracks[indices[0]].languageCode
                    }
                }

                if (!transcriptLanguageDropdown.value)
                    transcriptLanguageDropdown.value = transcriptLanguageDropdown.options[0]?.value
            }


            const transcriptTranslationLabel = transcriptContainer.createElement("div",
            {
                innerText: "Translate to: ",
                style: "margin-top: 10px; padding-bottom: 10px;"
            })

            const transcriptTranslationDropdown = transcriptTranslationLabel.createElement("select",
            {
                style: "margin-left: 53px; background-color: " + backgroundColor + "; color: var(--paper-listbox-color); border: 1px solid lightgray; border-radius: 5px; padding: 3px;",
                onchange: ()=>buildTranscriptUrlAndLoad()
            })

            const emptyOption = transcriptTranslationDropdown.createElement("option")

            for (const translationLanguage of transcriptObj.translationLanguages || [])
            {
                const option = transcriptTranslationDropdown.createElement("option",
                {
                    innerText: textOf(translationLanguage.languageName),
                    value: translationLanguage.languageCode
                })
            }

            transcriptTranslationDropdown.value = YCBsettings.preferredTranscriptLanguage

            if (!transcriptTranslationDropdown.value)
                transcriptTranslationDropdown.value = (YCBsettings.preferredTranscriptLanguage || "").split("-")[0]

            if (transcriptLanguageDropdown.value.startsWith(transcriptTranslationDropdown.value))
                transcriptTranslationDropdown.value = ""

            const transcriptTextContainer = transcriptContainer.createElement("div",
            {
                id: "transcriptTextContainer",
                style: "min-width: max-content; max-width: 92vw; border-top: 1px solid lightgray;"
            })

            if (isMobile)
            {
                const closeButton = transcriptContainer.createElement("div",
                {
                    innerText: "X",
                    style: "position: sticky; width: 25px; float: right; bottom: 0px; background-color: #f0f0f0ab; border-radius: 7px; padding: 10px 15px; text-align: center; font-size: 25px;",
                    onclick: function() { document.body.click() }
                })
            }


            buildTranscriptUrlAndLoad()


            function buildTranscriptUrlAndLoad()
            {
                const track = transcriptObj.captionTracks[transcriptLanguageDropdown.selectedIndex]
                const translation = transcriptLanguageDropdown.value.startsWith(transcriptTranslationDropdown.value) ? "" : transcriptTranslationDropdown.value

                const originalUrl = track && cleanCaptionUrl(track.baseUrl)

                loadTranscript(originalUrl && originalUrl + (translation ? "&tlang=" + translation : ""),
                               { panelParams: panelParams, videoId: videoId, lang: track?.languageCode, kind: track?.kind, translating: !!translation, originalUrl: originalUrl, steps: steps })
            }
        }
    })

    const showPeekText = function(text, popupId, isHtml)        // Used by the "Peek description", "Peek short summary" and "Peek full summary" buttons. The text is plain, unless isHtml is set.
    {
        const backdrop = document.body.createElement("div",
        {
            id: "descriptionBackdrop",
            style: "background: #0008; position: fixed; height: 100vh; width: 100vw; z-index: 9998;",
            onclick: function() { this.remove() }
        })

        return backdrop.createElement("div",
        {
            id: popupId,
            style: "position: fixed; inset: 0; margin: auto; height: max-content; width: 500px; background-color:"+ backgroundColor +
                   "; max-width: 90%; z-index: 9999; font-size: initial; line-height: 1.4; box-shadow: #0005 0px 0px 25px 20px; "+
                   "max-height: 90%; padding: 15px; color: var(--paper-listbox-color); overflow: auto; word-wrap: break-word;",
            [isHtml ? "innerHTML" : "innerText"]: text,
            onclick: ()=>event.stopPropagation()
        })
    }

    var viewDescriptionButton = createElement(elementName,
    {
        className: viewStoryboardButton.className,
        style: viewStoryboardButton.style.cssText,
        innerHTML: "Peek description",
        onclick: async function()
        {
            event.stopPropagation()

            document.body.click()

            if (selectedVideoURL != lastVideoUrl)
            {
                response = await makeRequest(selectedVideoURL)
                lastVideoUrl = selectedVideoURL
            }

            const description = response.match(/"shortDescription":"(.+?)[^\\]"/)[1].replaceAll("\\n","\n").replaceAll("\\r","\r").replaceAll("\\","")

            if (description.length < 2)
                alert("This video doesn't have a description.")
            else
                showPeekText(description, "peekDescription")
        }
    })

    var viewSummaryButton = createElement(elementName,
    {
        className: viewStoryboardButton.className,
        style: viewStoryboardButton.style.cssText,
        innerHTML: "Peek synopsis",
        onclick: async function()
        {
            event.stopPropagation()

            document.body.click()

            if (selectedVideoURL != lastVideoUrl)
            {
                response = await makeRequest(selectedVideoURL)
                lastVideoUrl = selectedVideoURL
            }

            const summary = extractAiSummary(response)

            if (!summary)
                alert("No synopsis available for this video.")
            else
                showPeekText(summary, "peekSummary")
        }
    })

    var viewFullSummaryButton = createElement(elementName,
    {
        className: viewStoryboardButton.className,
        style: viewStoryboardButton.style.cssText,
        innerHTML: "Peek summary",
        onclick: async function()
        {
            event.stopPropagation()

            document.body.click()

            const videoUrl = selectedVideoURL

            if (aiSummaryCache.has(videoUrl))
                return showPeekText(aiSummaryCache.get(videoUrl), "peekFullSummary", true)

            const popup = showPeekText("Loading the summary...", "peekFullSummary")           // The answer takes a few seconds to be generated, so the popup is shown right away and filled in later.

            try
            {
                const summary = await fetchFullAiSummary(videoUrl)

                aiSummaryCache.set(videoUrl, summary)

                if (popup.isConnected)                                                          // Skip it if the popup was dismissed while the request was running.
                    popup.innerHTML = summary
            }
            catch (e)
            {
                if (!popup.isConnected)
                    return

                popup.parentElement.remove()

                alert(e.message)
            }
        }
    })

    var viewCommentsButton = createElement(elementName,
    {
        className: viewStoryboardButton.className,
        style: viewStoryboardButton.style.cssText,
        innerHTML: "Peek comments",
        onclick: async function()
        {
            event.stopPropagation()

            document.body.click()

            if (selectedVideoURL != lastVideoUrl)
            {
                response = await makeRequest(selectedVideoURL)
                lastVideoUrl = selectedVideoURL
            }


            var apiKey = response.match(/"INNERTUBE_API_KEY":"(.+?)"/)[1]

            commentsVisitorData = response.match(/(?:"|\\x22)visitorData(?:"|\\x22):(?:"|\\x22)(.+?)(?:"|\\x22)/)?.[1]               // The continuation token belongs to the visitor session that loaded the page. Sending this id along with it keeps the
                                                                                                                                    // request in that same session, even when the page request and the comments request don't share the same cookies.
            commentsVideoId = selectedVideoURL.split(/v=|shorts[/]|youtu\.be[/]/)[1]?.split(/&|\?/)[0]

            let token = findCommentsToken(response)

            if (!token)
                return alert("Comments are turned off in this video.")

            //token = YCBsettings.sortByTopComments ? token.replace("ABeA", "AAeA") : token.replace("AAeA", "ABeA")                                                // One single character in the token is responsible for determining the sorting
                                                                                                                                                                 // of the comments, being A the "Top comments" and B the "Newest first".
            const pageName = selectedVideoURL.includes("/shorts/") ? "browse" : "next"

            const commentsContainer = document.body.createElement("div",
            {
                id: "commentsContainer",
                style: "position: fixed; top: 0; left: 0; right: 0; z-index: 9999; margin: auto; width: 700px; max-width: 92vw; overflow-y: scroll; padding: 10px;"+
                       "border: 1px solid lightgray; background-color: "+ backgroundColor +"; color: var(--paper-listbox-color); font-size: 15px; visibility: hidden;",
                onclick: ()=>event.stopPropagation()
            })
            commentsContainer.style.maxHeight = isMobile ? "92vh" : "97vh"

            const sortingDropdownLabel = commentsContainer.createElement("span", {innerText: "Sort by: "})

            const sortingDropdown = sortingDropdownLabel.createElement("select",
            {
                style: "background-color: " + backgroundColor + "; color: var(--paper-listbox-color); border: 1px solid lightgray; border-radius: 5px; padding: 3px; margin-bottom: 10px; margin-left: 5px;",
                onchange: function()
                {
                    commentsTextContainer.innerHTML = ""

                    //token = token.replace(/A(A|B)eA/, "A"+this.value+"eA")

                    loadCommentsOrReplies(commentsTextContainer, pageName, apiKey, token)
                }
            })

            sortingDropdown.createElement("option", {innerText: "Top comments", value: "A"})
            sortingDropdown.createElement("option", {innerText: "Newest first", value: "B"})

            sortingDropdown.value = YCBsettings.sortByTopComments ? "A" : "B"


            const commentsTextContainer = commentsContainer.createElement("div", {style: "border-top: 1px solid lightgray; padding-top: 10px;"})


            if (isMobile)
            {
                const closeButtonPositionContainer = commentsContainer.createElement("div", {style: "position: relative; right: 55px;"}, true)
                const closeButtonContainer = closeButtonPositionContainer.createElement("div", {style: "position: absolute; right: 0px;"})
                const closeButton = closeButtonContainer.createElement("div",
                {
                    innerText: "X",
                    style: "position: fixed; width: 25px; z-index: 99999; background-color: #ddd8; border-radius: 7px; padding: 10px 15px; text-align: center; font-size: 25px;",
                    onclick: function() { document.body.click() }
                })
            }

            loadCommentsOrReplies(commentsTextContainer, pageName, apiKey, token)
        }
    })

    var viewChannelButton = createElement(elementName,
    {
        className: viewStoryboardButton.className,
        style: viewStoryboardButton.style.cssText,
        innerHTML: "Peek channel",
        onclick: async function()
        {
            event.stopPropagation()

            document.body.click()

            if (selectedVideoURL != lastVideoUrl)
            {
                response = await makeRequest(selectedVideoURL)
                lastVideoUrl = selectedVideoURL
            }


            const channelId = response.match(/"channelId":"(.+?)"/)

            const channelViewportContainer = document.body.createElement("div",
            {
                id: "channelViewportContainer",
                style: "position: fixed; width: 720px; max-width: 100vw; height: "+ (isMobile ? "91vh" : "100vh") +"; top: 0; left: 0px; right: 0px; z-index: 9999; margin: auto; background-color: "+ backgroundColor +";"
            })

            const channelViewport = channelViewportContainer.createElement("iframe",
            {
                style: "width: calc(100% - 4px); height: 100%;",
                src: "https://www.youtube.com/channel/" + channelId[1]
            })

            if (isMobile)
            {
                const closeButton = channelViewportContainer.createElement("div",
                {
                    innerText: "X",
                    style: "position: absolute; width: 25px; top: 0px; z-index: 99999; background-color: #ddd; border-radius: 7px; padding: 10px 15px; text-align: center; font-size: 25px;",
                    onclick: function() { document.body.click() }
                }, true)
            }
        }
    })

    var viewThumbnailButton = createElement(elementName,
    {
        id: "viewThumbnailButton",
        className: viewStoryboardButton.className,
        style: viewStoryboardButton.style.cssText,
        innerHTML: "View high-res thumbnail",
        onclick: function()
        {
            event.stopPropagation()             // Prevent the click event from reaching the body, otherwise the thumbnail is removed right after.

            if (!isMobile)
                document.body.click()
            else
                this.parentElement.click()              // On mobile, the menu creates a backdrop above the body which is only dismissed when clicked. Clicking the body element doesn't work in this case.

            const videoId = selectedVideoURL.split(/v=|shorts[/]|youtu\.be[/]/)[1]?.split(/&|\?/)[0]

            const img = document.body.createElement("img",
            {
                id: "highresThumbnail",
                src: "https://i.ytimg.com/vi_webp/" + videoId + "/maxresdefault.webp",
                style: "position: fixed; z-index: 9999; max-height: 100vh; max-width: 100vw; margin: auto; top: 0px; left: 0px; right: 0px;",
                onload: function()
                {
                    if (this.clientWidth == 120)                // The default thumbnail URL points to the biggest size and highest quality. But sometimes it can happen that this kind of thumbnail is not available (especially on older videos). When this
                    {                                           // happens, YouTube responds with a small placeholder image with 120 width. This checks if it's the placeholder, and if so, tries again with a lower quality version and then a smaller size.
                        this.onload = function()
                        {
                            if (this.clientWidth == 120)
                            {
                                this.onload = function()
                                {
                                    if (this.clientWidth == 120)
                                    {
                                        this.onload = function()
                                        {
                                            if (this.clientWidth == 120)
                                            {
                                                alert("Thumbnail not found!")

                                                this.onload = undefined
                                            }
                                        }

                                        this.src = "https://i.ytimg.com/vi/" + videoId + "/hqdefault.jpg"
                                    }
                                }

                                this.src = "https://i.ytimg.com/vi_webp/" + videoId + "/hqdefault.webp"
                            }
                        }

                        this.src = "https://i.ytimg.com/vi/" + videoId + "/maxresdefault.jpg"
                    }
                }
            })
        }
    })


    viewStoryboardButton.style.borderRadius = "12px 12px 0px 0px"
    viewThumbnailButton.style.borderRadius = "0px 0px 12px 12px"


    var floatingBurgerContainer = document.body.createElement("div",
    {
        id: "floatingBurgerContainer",
        style: "visibility: hidden; position: fixed; z-index: 9999; padding: 30px 30px; border-radius: 50px !important;"
    })

    var floatingBurgerBtn = floatingBurgerContainer.createElement("div",
    {
        id: "floatingBurgerBtn",
        style: "display: flex; justify-content: right; font-size: 16px; z-index: 9999; cursor: pointer; text-shadow: black 0px 0px 2px;" +
               "padding: 5px 10px; border-radius: 50px !important; border: 1px solid gray; background: white; color: #333;",
        innerHTML: "☰",
        onclick: function()
        {
            event.stopPropagation()

            burgerMenu.style.visibility = "visible"
        }
    })

    var burgerMenu = floatingBurgerBtn.createElement("div",
    {
        id: "burgerMenu",
        style: "visibility: hidden; position: absolute; color: var(--paper-listbox-color); background-color:"+ backgroundColor +
               "; border-radius: 12px; box-shadow: #0000004d 0px 0px 15px 10px; text-shadow: initial;",
    })

    burgerMenu.appendChild(viewStoryboardButton)
    burgerMenu.appendChild(viewTranscriptButton)
    burgerMenu.appendChild(viewDescriptionButton)
    burgerMenu.appendChild(viewSummaryButton)
    burgerMenu.appendChild(viewFullSummaryButton)
    burgerMenu.appendChild(viewCommentsButton)
    burgerMenu.appendChild(viewChannelButton)
    burgerMenu.appendChild(viewThumbnailButton)
}


/* Suppress the burger button while the Ctrl key is held */
{
    const updateCtrlState = function(e)
    {
        isCtrlHeld = e.ctrlKey                                              // The modifier state is accurate on key and mouse events alike, so Ctrl's state also gets re-synced on mouse movement.

        if (isCtrlHeld && burgerMenu.style.visibility != "visible")         // Hide the button right away, instead of waiting for the next poll. An already opened menu is left alone.
            floatingBurgerContainer.style.visibility = "hidden"
    }

    window.addEventListener("keydown", updateCtrlState, true)
    window.addEventListener("keyup", updateCtrlState, true)
    window.addEventListener("mousemove", updateCtrlState, true)
    window.addEventListener("blur", function() { isCtrlHeld = false })      // Ctrl's keyup isn't received when the window loses focus while it's held (e.g. Ctrl+T or Ctrl+Tab).
}




(async ()=>
{
    // Load all YouTube Clickbait-Buster's settings
    await loadYCBsettings()


    /* Add the styles */
    {
        const style = document.head.createElement("style",
        {
            innerHTML: `.menu-item-button:hover { background-color: #aaa5 !important; }              /* Add the desktop version's hover for the recommendation menu items. */
                        transcript text { display: block; margin-top: 10px; }                        /* Separate each line of the transcript. By default the transcript lines are displayed in a single continuous line. */
                        .naturalWidth > div > div { opacity: 0.8 !important; }                       /* Make the timestamps more opaque when there's enough screen space for the image to be displayed in full size. */
                        .hasSpace > div { margin: 1px !important; }                                  /* Add a margin around chunks to visually separate them when there's enough space for more than one column. */
                        #floatingBurgerBtn:hover { background: #e8e8e8 !important; }

                        #burgerMenu .menu-item-button {
                            font-family: Roboto, Arial, sans-serif;
                            font-size: 16px;
                        }`
        })

        if (YCBsettings.fullTitles)
        {
            style.innerHTML += ".yt-lockup-metadata-view-model-wiz__title, .yt-lockup-metadata-view-model__title, #video-title, h3, h4, a { max-height: initial !important; -webkit-line-clamp: initial !important; white-space: initial !important; }"                // The full video title style.
            style.innerHTML += "#title.ytd-channel-video-player-renderer { max-height: initial !important; }"
        }

        if (YCBsettings.dimmWatchedVideos && /youtu(be\.com|\.be)/.test(location.hostname))
            style.innerHTML += ":visited, :visited h3, :visited #video-title { &[href*='youtube.com'], &[href*='youtu.be'] { color: #aaa !important; } }"                // Dim the title of the watched videos.

    }

    const videosSelector = isMobile ? "ytm-rich-item-renderer, ytm-video-with-context-renderer, ytm-compact-video-renderer, ytm-compact-playlist-renderer, ytm-compact-show-renderer, ytm-playlist-video-renderer"
                                    //: "ytd-rich-item-renderer, ytd-grid-video-renderer, ytd-compact-video-renderer, ytd-compact-playlist-renderer, ytd-compact-movie-renderer, ytd-playlist-video-renderer, ytd-reel-item-renderer, ytd-video-renderer, ytd-compact-radio-renderer, #items yt-lockup-view-model"
                                    : ":is(#related, #secondary, #items[class*='watch-next']) a:is([href*='/watch?'], [href*='/shorts/']):is([aria-label], [aria-haspopup]):not(#endpoint, [force-new-state])"
    //if (!isMobile)
      //  addMenuItems()

    if (isMobile)
    {
        document.body.addEventListener("mousedown", function()                      // Process all video items every time the user clicks anywhere on the page. Although not
        {                                                                           // ideal, it's the most guaranteed way of working reliably regardless of the situation.
            const videoItems = document.querySelectorAll(videosSelector)

            for (let i=0; i < videoItems.length; i++)
                processVideoItem(videoItems[i])
        })
    }

    timeout = null

    setInterval(()=>
    {
        node = document.querySelectorAll(":is([href*='/watch?'], [href*='/shorts/'], [href*='youtu.be/']):hover, :is(yt-lockup-view-model, ytm-shorts-lockup-view-model):hover [href]")[0]

        isVideoPage = location.href.includes("youtube.com/watch?")

        if (isCtrlHeld && burgerMenu.style.visibility != "visible")
        {
            floatingBurgerContainer.style.visibility = "hidden"

            return
        }

        if (node)
        {
            if (burgerMenu.style.visibility == "visible")
                return

            processVideoItem(node)
        }
        else
        {
            if (document.querySelector(":is(#burgerMenuBtn, #floatingBurgerBtn, #floatingBurgerContainer, .ytd-video-preview):hover"))
                return

            floatingBurgerContainer.style.visibility = "hidden"
        }

    }, 250)


    window.onresize = function() { checkScreenSpaceAndAdaptStoryboard() }
    screen.orientation.onchange = function() { checkScreenSpaceAndAdaptStoryboard() }

})()



function addMenuItems()
{
    const waitForMenu = setInterval(function()
    {
        const menu = isMobile ? document.getElementsByClassName("yt-spec-bottom-sheet-layout")[0] : document.querySelector("#related .yt-lockup-metadata-view-model__menu-button button .yt-spec-touch-feedback-shape__fill, :is(ytd-shelf-renderer, ytd-rich-grid-renderer) #details #menu button")

        if (!menu)
            return

        clearInterval(waitForMenu)

        if (document.getElementById("viewStoryboardButton") || document.getElementById("viewThumbnailButton"))
        {
            const isYRRHInstalled = document.getElementById("hideChannelButton")
            let widthPx = "230px"

            if (isYRRHInstalled)
                widthPx = "260px"

            const _menu = document.getElementById("viewStoryboardButton").parentElement.parentElement                                                                                                  // YouTube resets the menu size everytime it's opened,
            _menu.style = "max-height: max-content !important; max-width: max(100%, "+widthPx+") !important; height: max-content !important; width: max(100%, "+widthPx+") !important;"                // so the script needs to force max size right after.

            const bottomValue = _menu.firstElementChild.getBoundingClientRect().bottom
            const menuContainer = _menu.parentElement.parentElement.style

            if (bottomValue > screen.height)                                                                      // If the menu is opened when there's little vertical space or the menu items were removed, the menu's
                menuContainer.top = parseInt(menuContainer.top) - (bottomValue - screen.height + 10) + "px"       // bottom will be displayed out of bounds. This forces the menu to be moved up when that happens.

                return
        }


        if (isMobile)
        {
            menu.appendChild(viewStoryboardButton)
            menu.appendChild(viewTranscriptButton)
            menu.appendChild(viewDescriptionButton)
            menu.appendChild(viewSummaryButton)
            menu.appendChild(viewFullSummaryButton)
            menu.appendChild(viewCommentsButton)
            menu.appendChild(viewChannelButton)
            menu.appendChild(viewThumbnailButton)
        }

    }, 100)
}

function processVideoItem(node)
{
    if (isMobile)
    {
        const videoTitleEll = node.querySelector(isMobile ? "h3, h4" : "#video-title, #movie-title, .yt-lockup-metadata-view-model__title")

        if (!videoTitleEll)
            return

        var videoUrl = videoTitleEll.href || videoTitleEll.parentElement.href || videoTitleEll.parentElement.parentElement.href
    }
    else
    {
        element = node
        isRelatedVideo = true

        if (!isVideoPage)
        {
            if (/youtube\.com\/(@|c(hannel)?\/)/.test(location.href))
            {
                element = element.parentElement.parentElement

                if (element.parentElement.parentElement.id == "details" || ["details", "thumbnail"].includes(element.parentElement.id))
                    element = element.parentElement.parentElement.parentElement.parentElement
            }
        }
        else
        {
            element = element.parentElement

            if (element.parentElement.id == "published-time-text")
                isRelatedVideo = false
        }

        brect = element.getBoundingClientRect()
        yPos = brect.top
        xPos = brect.right
        width = brect.width

        if (isVideoPage && isRelatedVideo)
        {
            yPos = yPos+30
            xPos = xPos-56
            floatingBurgerContainer.style.paddingTop = "0px"
        }
        else
        {
            yPos = yPos-30
            xPos = xPos-60
            floatingBurgerContainer.style.paddingTop = "30px"
        }


        floatingBurgerContainer.style.top = yPos+"px"
        floatingBurgerContainer.style.left = xPos+"px"

        floatingBurgerContainer.style.visibility = "visible"

        selectedVideoURL = node.href
    }


    if (isMobile)
    {
        const videoMenuBtn = node.querySelector(isMobile ? ".media-item-menu" : "#related .yt-lockup-metadata-view-model__menu-button button .yt-spec-touch-feedback-shape__fill, :is(#items, #content) ytd-menu-renderer button")

        // Because the recommendation's side-menu is separated from the recommendations container, this listens to clicks on each three-dot
        // button and store in a variable in what recommendation it was clicked, to then be used to load the storyboards or thumbnail.

        if (videoMenuBtn)
        {
            videoMenuBtn.onclick = function()
            {
                selectedVideoURL = videoUrl
                addMenuItems()
            }
        }
    }
}

function createStoryboardImg(num, storyboardContainer, urlSplit, param, mode, videoLength, secondsGap, lastTime = 0)
{
    const chunkContainer = storyboardContainer.createElement("div",
    {
        style: "position: relative; display: inline-block; width: min-content;",
        contentEditable: false
    })

    const timestampsContainer = chunkContainer.createElement("div", {style: "position: absolute; display: grid; width: 100%; align-items: self-end; justify-items: end; pointer-events: none; opacity: 0.4;"})


    const base = urlSplit[0].replace("L$L/$N","L"+mode+"/M"+num++)              // The storyboard URL uses the "L#/M#" parameter to determine the type and part of the storyboard to load. L1 is the
    const img = chunkContainer.createElement("img",                             // storyboard chunk with 60 frames, and L2 is the one with 25 frames. M0 is the first chunk, M1 the second, and so on.
    {
        src: base+param,
        style: "vertical-align: top; max-width: "+ (isMobile ? "100vw;" : "97.6vw;") + (YCBsettings.fullHeightStoryboard ? " height: 100vh;" : ""),
        onload: function()
        {
            const firstImg = storyboardContainer.firstChild.lastChild

            if (YCBsettings.fullHeightStoryboard && this.naturalHeight < firstImg.naturalHeight)               // The last chunk usually has fewer frames, so it's smaller than the others. Instead of stretching it to the full height,
                this.style.height = "calc(100vh * "+ this.naturalHeight / firstImg.naturalHeight +")"          // it's scaled like the other chunks (the first one is 100vh), so its frames are the same size.

            const framesWidth = firstImg.naturalWidth / 5
            const framesHeight = firstImg.naturalHeight / 5

            timestampsContainer.style.height = this.height < firstImg.height ? this.height + "px" : "100%"

            const numColumns = Math.round(this.naturalWidth / framesWidth)
            let numRows = Math.round(this.naturalHeight / framesHeight)

            if (videoLength < 20)
                numRows = videoLength < 5 ? 1 : videoLength < 10 ? 2 : videoLength < 15 ? 3 : 4

            timestampsContainer.style.cssText += "grid-template-columns: repeat("+ numColumns +", 1fr); grid-template-rows: repeat("+ numRows +", 1fr);"

            for (let i=0; i < numRows; i++)
            {
                for (let j=0; j < numColumns; j++)
                {
                    let seconds = 0

                    if (i || j || storyboardContainer.children.length > 1)                      // Only calculate the gap if it's not the first timestamp of the first chunk.
                        seconds = lastTime += secondsGap

                    if (seconds > videoLength)
                        seconds = videoLength

                    const date = new Date(null)
                    date.setSeconds(seconds)
                    const time = seconds >= 3600 ? date.toISOString().substr(11, 8) : date.toISOString().substr(14, 5)                      // If the timestamp is above 1 hour, include the hours digit in the timestamp.

                    const timestamp = timestampsContainer.createElement("a",
                    {
                        href: selectedVideoURL + "&t=" + seconds,
                        innerText: time,
                        style: "padding: 0px 2px; border-radius: 2px; background-color: #222; color: white;" +
                                "font-weight: 500; font-size: 11px; text-decoration: none; pointer-events: auto;"
                    })


                    if (seconds == videoLength)
                        break

                }
            }


            if (storyboardContainer.children.length == 2 && hasSpace == undefined)
                checkScreenSpaceAndAdaptStoryboard()


            storyboardContainer.focus()

            createStoryboardImg(num, storyboardContainer, urlSplit, param, mode, videoLength, secondsGap, lastTime)                     // Keep loading the storyboard chunks until there's no more left.
        },
        onerror: function()
        {
            storyboardContainer.style.overflowY = storyboardContainer.scrollHeight < screen.height ? "hidden" : "scroll"                    // Hide the scrollbar when there's not enough chunks to overflow. It needs to be either
                                                                                                                                            // scroll or hidden, as in the auto mode the scrollbar stays on top of the image.
            storyboardContainer.contentEditable = false

            if (storyboardContainer.children.length == 1)
            {
                alert("Storyboard not available for this video!")

                storyboardContainer.remove()
            }

            this.parentElement.remove()

            checkScreenSpaceAndAdaptStoryboard()
        }
    })
}

function checkScreenSpaceAndAdaptStoryboard(numChunkColumns = YCBsettings.numberChunkColumns)
{
    const storyboardContainer = document.getElementById("storyboard")

    if (!storyboardContainer)
        return

    const firstImg = storyboardContainer.firstChild.lastChild

    if (YCBsettings.numberChunkColumns > 1 && numChunkColumns > 0)
    {
        if (storyboardContainer.children.length > 1)
        {
            if (firstImg.naturalWidth == firstImg.width)                        // If the chunk is in it's full size.
            {
                const containerSize = (isMobile ? 2 : 21) + firstImg.naturalWidth * numChunkColumns

                hasSpace = screen.width > containerSize

                if (hasSpace)
                {
                    storyboardContainer.style.gridTemplateColumns = "repeat("+ numChunkColumns +", 1fr)"

                    if (numChunkColumns > 1)
                        storyboardContainer.classList.add("hasSpace")
                }
                else
                {
                    storyboardContainer.classList.remove("hasSpace")

                    checkScreenSpaceAndAdaptStoryboard(numChunkColumns-1)                       // If the specified number of columns doesn't fit in the screen, fallback to one less column and try again, until a number that fits is found.
                }
            }
        }
    }

    if (storyboardContainer.style.overflowY != "inherit")                       // Only auto-adapt the storyboard after it finished loading all chunks.
    {
        const lastChunk = storyboardContainer.lastChild
        const lastImg = lastChunk.lastChild

        lastChunk.firstChild.style.height = lastImg.height <= firstImg.height ? lastImg.height-1 + "px" : "100%"


        storyboardContainer.style.overflowY = storyboardContainer.scrollHeight < screen.height ? "hidden" : "scroll"
    }

    if (firstImg.naturalWidth - firstImg.width < 50)
        storyboardContainer.classList.add("naturalWidth")
    else
        storyboardContainer.classList.remove("naturalWidth")
}

function textOf(text)                                                           // YouTube texts come as { simpleText }, { runs: [{ text }] } or { elementsAttributedString: { content } }, depending on the client.
{
    return typeof text == "string" ? text : text?.simpleText ?? text?.runs?.map(run => run.text).join("") ?? text?.elementsAttributedString?.content ?? ""
}

function cleanCaptionUrl(baseUrl)
{
    return baseUrl.replace(/&fmt=[^&]*/, "")                                    // Without a format, the captions come in the simple <transcript><text start dur> XML.
}

const ANDROID_CLIENT_VERSIONS = ["21.26.364", "19.29.37"]                       // The most recent one, and an older one that is known to work with the transcript request.

function androidClient(version)
{
    return {
        clientName: "ANDROID",
        clientVersion: version,
        androidSdkVersion: 30,
        userAgent: "com.google.android.youtube/"+ version +" (Linux; U; Android 11) gzip",
        osName: "Android",
        osVersion: "11"
    }
}

function describeResponse(text)                                                 // A short description of a response, for the details of a failure.
{
    if (!text || !text.trim())
        return "empty response"

    try
    {
        const error = JSON.parse(text).error

        if (error)
            return "error "+ (error.code || "") +" "+ (error.status || error.message || "")
    }
    catch (e) {}

    if (/automated queries|unusual traffic|<title>Sorry/i.test(text))
        return "blocked by YouTube (its \"automated queries\" page)"

    return text.length +" characters"+ (text.trim()[0] == "{" ? "" : ", starting with: "+ text.trim().slice(0, 60))
}

async function getCaptionTracks(html, videoId, steps = [])
{
    // YouTube now requires a "PO token" in the captions requests (the &pot= parameter). It's generated by the player's own anti-bot script in the page, so it's never in any response and can't be requested.
    // But the captions of the ANDROID client come in links that don't need it. That's the way the youtube-transcript-api project gets them.
    let captions
    let playerResponse

    try
    {
        const apiKey = html.match(/"INNERTUBE_API_KEY":"(.+?)"/)?.[1]

        playerResponse = await makeRequest("https://www.youtube.com/youtubei/v1/player?prettyPrint=false" + (apiKey ? "&key="+apiKey : ""), JSON.stringify(
        {
            context: { client: androidClient(ANDROID_CLIENT_VERSIONS[0]) },
            videoId: videoId
        }), "omit")                                                             // This client doesn't use cookies.

        const json = JSON.parse(playerResponse)

        captions = json?.captions?.playerCaptionsTracklistRenderer

        if (!captions?.captionTracks?.length)
            steps.push("player API: no captions ("+ (json?.playabilityStatus?.status || "?") + (json?.playabilityStatus?.reason ? ", "+ json.playabilityStatus.reason : "") +")")
    }
    catch (e)
    {
        steps.push("player API: "+ describeResponse(playerResponse) + (playerResponse === undefined ? " ("+ (e.message || e) +")" : ""))

        console.warn("YouTube Clickbait-Buster: couldn't get the captions list from the player API.", e)
    }

    let pageCaptions                                                            // The captions list that comes with the page. Its links need the token, but it has the list of languages that captions can be translated to.

    try
    {
        pageCaptions = findKeyDeep(getPageData(html, "ytInitialPlayerResponse"), "playerCaptionsTracklistRenderer")

        if (!pageCaptions)
        {
            const match = html.match(/"playerCaptionsTracklistRenderer":({"captionTracks":\[{"baseUrl".+?}\].+?}.+?\].+?})},"videoDetails"/)

            if (match)
                pageCaptions = JSON.parse(unescape(decodeURI(match[1])).replaceAll("\\u0026","&"))
        }
    }
    catch (e) {}

    if (!captions?.captionTracks?.length)
        captions = pageCaptions
    else if (!captions.translationLanguages?.length && pageCaptions?.translationLanguages?.length)
        captions.translationLanguages = pageCaptions.translationLanguages

    return captions?.captionTracks?.length ? captions : null
}

async function fetchCaptions(url, credentials, label, details)
{
    try
    {
        // With cookies, the request is made from the page itself when possible, since that's exactly how the video player requests the captions.
        const body = credentials == "include" && location.origin == "https://www.youtube.com" ? await (await fetch(url, { credentials: "include" })).text()
                                                                                              : await makeRequest(url, undefined, credentials)
        const lines = parseTimedText(body)

        if (!lines.length)
            details.push(label +": "+ describeResponse(body))

        return lines
    }
    catch (e) { details.push(label +": "+ (e.message || e)) }

    return []
}

async function loadTranscript(url, { panelParams, videoId, lang, kind, translating, originalUrl, steps = [] } = {})
{
    const transcriptTextContainer = document.getElementById("transcriptTextContainer")

    if (!transcriptTextContainer)
        return

    transcriptTextContainer.innerHTML = ""
    transcriptTextContainer.dataset.session = (+transcriptTextContainer.dataset.session || 0) + 1                       // Changing the language while the previous one is still loading must not mix both.

    const session = transcriptTextContainer.dataset.session
    const details = [...steps]

    let lines = []
    let note

    // Three ways to get it, from the best to the last resort:
    // 1. The captions link. It's the only one that can translate, but it needs the token in some videos. The links marked with exp=xpe are the ones that do, so those are skipped if there is another way.
    // 2. The transcript request of the ANDROID client, with the parameters built here. It's the same transcript that the video's page shows.
    // 3. The transcript request of the page itself, with the parameters it came with.
    const needsToken = /[?&]exp=xp[ev]\b/.test(url || "")

    if (url && (!needsToken || !(panelParams || videoId && lang)))
    {
        lines = await fetchCaptions(url, "omit", "captions", details)

        if (!lines.length && translating)                                       // YouTube blocks the translations that are requested without cookies. So it's tried again like the video player does it.
            lines = await fetchCaptions(url, "include", "captions with cookies", details)

        if (!lines.length && translating && originalUrl)                        // If the translation can't be had, the original language is better than nothing.
        {
            lines = await fetchCaptions(originalUrl, "omit", "original captions", details)

            if (lines.length)
                note = "YouTube didn't allow the translation, so this is the transcript in its original language"+ (lang ? " ("+ lang +")" : "") +"."
        }
    }
    else if (url)
        details.push("captions: skipped, the link requires the token")

    if (!lines.length && videoId && lang)
    {
        lines = await loadTranscriptAndroid(videoId, lang, kind, details)

        if (lines.length && translating)
            note = "The translation couldn't be loaded, so this is the transcript in its original language ("+ lang +")."
    }

    if (!lines.length && panelParams)
    {
        const panel = await loadTranscriptPanel(panelParams, details)

        lines = panel.lines

        if (lines.length)
            note = "Showing the transcript that YouTube offers by default"+ (panel.language ? " ("+ panel.language +")" : "") +". The selected language or translation couldn't be loaded, as YouTube may be requiring a token for it."
    }

    if (!transcriptTextContainer.isConnected || transcriptTextContainer.dataset.session != session)
        return

    if (!lines.length)
    {
        console.warn("YouTube Clickbait-Buster: no transcript could be loaded.", details)

        transcriptTextContainer.createElement("div",
        {
            innerText: "YouTube didn't return the transcript for this video. For some videos, it requires a token that's generated by the video player and that can't be obtained from here.",
            style: "padding: 10px 0 5px 0; max-width: 500px; color: gray;"
        })

        transcriptTextContainer.createElement("div",
        {
            innerText: "Details: "+ (details.join("; ") || "no source available") +".",
            style: "padding-bottom: 10px; max-width: 500px; color: gray; font-size: 12px; word-break: break-word;"
        })

        return
    }

    if (note)
        transcriptTextContainer.createElement("div", { innerText: note, style: "padding: 8px 0; max-width: 500px; color: gray; font-size: 13px;" })

    const list = transcriptTextContainer.createElement("div", { style: "width: max-content; max-width: 96vw; display: block; left: 0; right: 0; position: relative; margin: auto;" })

    for (const line of lines)
    {
        const seconds = Math.floor(line.start)

        const date = new Date(null)
        date.setSeconds(seconds)
        const time = seconds >= 3600 ? date.toISOString().substr(11, 8) : date.toISOString().substr(14, 5)

        const row = list.createElement("div", { style: "display: block;" })

        const timestamp = row.createElement("a",
        {
            href: selectedVideoURL + "&t=" + seconds,
            style: "background-color: #aaa5; color: var(--paper-listbox-color); padding: 2px 5px 1px 5px; margin-right: 10px; text-decoration: none;",
            innerText: time
        })

        row.createElement("span", { innerText: line.text })
    }
}

function buildTranscriptParams(videoId, lang, kind)                              // The "params" of the transcript request are a protobuf message, which is: the video id, and the track (its kind, "asr" if it's auto-generated, and its language), among other fixed things.
{
    const varint = value => { const bytes = []; for (; value > 0x7f; value >>>= 7) bytes.push((value & 0x7f) | 0x80); return [...bytes, value] }
    const string = (field, value) => { const bytes = [...new TextEncoder().encode(value)]; return [(field << 3) | 2, ...varint(bytes.length), ...bytes] }
    const number = (field, value) => [(field << 3), ...varint(value)]
    const base64 = bytes => btoa(String.fromCharCode(...bytes))

    const track = [...string(1, kind || ""), ...string(2, lang), ...string(3, "")]

    return base64([...string(1, videoId), ...string(2, encodeURIComponent(base64(track))), ...number(3, 1),
                   ...string(5, "engagement-panel-searchable-transcript-search-panel"), ...number(6, 1), ...number(7, 1), ...number(8, 1)])
}

function readTranscriptSegments(json)                                            // The segments come inside different structures depending on the client, but they are always in "initialSegments".
{
    return (findKeyDeep(json, "initialSegments") || []).map(item => item.transcriptSegmentRenderer).filter(Boolean)       // The items that aren't segments are the chapter titles.
           .map(segment => ({ start: Number(segment.startMs) / 1000, text: textOf(segment.snippet).trim() })).filter(line => line.text)
}

async function loadTranscriptAndroid(videoId, lang, kind, details = [])
{
    const visitorData = response.match(/"visitorData":"([^"]+)"/)?.[1]
    const kinds = kind == "asr" ? ["asr", ""] : ["", "asr"]                       // Just in case the kind of the track isn't the one that the request needs.

    for (const version of ANDROID_CLIENT_VERSIONS)
    {
        for (const trackKind of kinds)
        {
            let res

            try
            {
                res = await makeRequest("https://www.youtube.com/youtubei/v1/get_transcript?prettyPrint=false", JSON.stringify(
                {
                    context: { client: { ...androidClient(version), hl: lang, ...(visitorData ? { visitorData: visitorData } : {}) } },
                    params: buildTranscriptParams(videoId, lang, trackKind)
                }), "omit")

                const lines = readTranscriptSegments(JSON.parse(res))

                if (lines.length)
                    return lines

                details.push("transcript "+ version +"/"+ (trackKind || "manual") +": "+ describeResponse(res))
            }
            catch (e) { details.push("transcript "+ version +"/"+ (trackKind || "manual") +": "+ describeResponse(res) + (res === undefined ? " ("+ (e.message || e) +")" : "")) }
        }
    }

    return []
}

async function loadTranscriptPanel(params, details = [])                         // The same transcript that the "Show transcript" button of the video's page displays.
{
    let res

    try
    {
        const clientVersion = response.match(/"INNERTUBE_CLIENT_VERSION":"(.+?)"/)?.[1] || "2.20260101.00.00"

        res = await makeRequest("https://www.youtube.com/youtubei/v1/get_transcript?prettyPrint=false", JSON.stringify(
        {
            context: { client: { clientName: "WEB", clientVersion: clientVersion } },
            params: params
        }))

        const json = JSON.parse(res)
        const lines = readTranscriptSegments(json)
        const languageMenu = findKeyDeep(json, "languageMenu")?.sortFilterSubMenuRenderer?.subMenuItems

        if (!lines.length)
            details.push("page transcript: "+ describeResponse(res))

        return { lines: lines, language: textOf(languageMenu?.find(item => item.selected)?.title) }
    }
    catch (e)
    {
        details.push("page transcript: "+ describeResponse(res) + (res === undefined ? " ("+ (e.message || e) +")" : ""))

        console.warn("YouTube Clickbait-Buster: the transcript panel request failed.", e)

        return { lines: [] }
    }
}

function parseTimedText(body)                                                    // Supports the three formats the captions can come in.
{
    const text = (body || "").trim()

    if (!text)
        return []

    if (text[0] == "{")                                                          // json3
    {
        try
        {
            return (JSON.parse(text).events || []).filter(event => event.segs)
                   .map(event => ({ start: (event.tStartMs || 0) / 1000, text: event.segs.map(seg => seg.utf8).join("").replaceAll("\n", " ").trim() })).filter(line => line.text)
        }
        catch (e) { return [] }
    }

    const xml = new DOMParser().parseFromString(text, "text/xml")

    if (xml.querySelector("parsererror") || !["transcript", "timedtext"].includes(xml.documentElement.nodeName))              // Not captions, e.g. an HTML error page.
        return []

    const decode = string => new DOMParser().parseFromString(string, "text/html").documentElement.textContent      // The text of the captions is HTML-escaped inside the XML. This also drops the formatting tags.

    return [...xml.querySelectorAll("text, p")]
           .map(element => ({ start: element.hasAttribute("start") ? Number(element.getAttribute("start")) : Number(element.getAttribute("t") || 0) / 1000,          // <text start="seconds"> or <p t="milliseconds">
                              text: decode(element.textContent).replaceAll("\n", " ").trim() }))
           .filter(line => line.text)
}

function findCommentsToken(html)
{
    // A watch page holds several continuation tokens: for the comments, the related videos, and, depending on the browser and the experiments YouTube is running, for things like the AI summary chip.
    // Taking just the first one isn't reliable. Every token encodes the id of the section it loads, and the comments' one is "comments-section", so the right token is picked by decoding them.

    const pattern = isMobile ? /\\x22continuationCommand\\x22:\\x7b\\x22token\\x22:\\x22(\w+)\\x22/g
                             : /"continuationCommand":\{(?:"request":"[^"]*",)?"token":"([^"]+)"/g

    const tokens = [...html.matchAll(pattern)].map(m => m[1])

    const commentsToken = tokens.find(function(token)
    {
        try
        {
            const base64 = decodeURIComponent(token).replaceAll("-", "+").replaceAll("_", "/")

            return atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")).includes("comments-section")
        }
        catch (e) { return false }
    })

    return commentsToken || tokens[0]                // If none is identifiable, fall back to the first one, as it was before.
}

async function loadCommentsOrReplies(container, pageName, apiKey, token, isReplies = false)
{
    let res
    const url = "https://www.youtube.com/youtubei/v1/"+ pageName +"?prettyPrint=false"
    const client = { clientName: "WEB", clientVersion: "2.2022021" }

    if (commentsVisitorData)
        client.visitorData = commentsVisitorData

    const body = JSON.stringify({ context: { client: client }, continuation: token })

    const session = container.dataset.session                                   // Identifies the "Show replies" click this request belongs to. If the replies are hidden while the request is running, the response is discarded.

    if (location.hostname.includes("youtube.com"))
        res = await ( await fetch(url, { method: "POST", body: body }) ).text()
    else
        res = await makeRequest(url, body)

    if (!container.isConnected || container.dataset.session != session)         // The popup was closed, or the replies were hidden, while the request was running.
        return
    //const xhrComments = new XMLHttpRequest()
    //xhrComments.open('POST', "https://www.youtube.com/youtubei/v1/"+ pageName +"?prettyPrint=false")//&key="+ apiKey)
    //xhrComments.onload = function()
    {
        //let response = xhrComments.responseText

//console.log(res)
        let responseObj
        try { responseObj = JSON.parse(res) }
        catch(e)
        {
            if (isReplies)
                showRepliesError(container)
            else
                alert("Error while trying to fetch the comments. The server refused the request.")

            return
        }
        //console.log(responseObj)
        const mutations = responseObj.frameworkUpdates?.entityBatchUpdate?.mutations
        const endpoints = responseObj.onResponseReceivedEndpoints

        if (!mutations && !endpoints)
        {
            if (isReplies)
                showRepliesError(container)
            else
                alert("Comments are turned off in this video.")

            return
        }

        const items = []                                                                // The list of threads (or replies) in display order, plus the "more replies" item at the end. They come in two endpoints: the comments header
                                                                                        // and the comments themselves, in the first load. The replies come in just one.
        for (const endpoint of endpoints || [])
            items.push(...((endpoint.reloadContinuationItemsCommand || endpoint.appendContinuationItemsAction)?.continuationItems || []))

        const entities = indexEntities(mutations)

        let batch = items.map(item => readComment(item, entities)).filter(Boolean)

        if (!batch.length && !isReplies && mutations)                                   // If the threads couldn't be matched with their data, display the comments in the order their data came.
            batch = mutations.map(mutation => readCommentEntity(mutation?.payload?.commentEntityPayload)).filter(Boolean)

        if (isReplies)
            batch = takeNewReplies(container, batch)                                    // Guards against YouTube returning the same replies again and again, which would otherwise loop forever.

        if (!batch.length)
        {
            if (isReplies)
                showRepliesError(container)
            else
                alert("This video doesn't have any comments yet.")

            return
        }


        if (!isReplies)
        {
            const commentsContainer = document.getElementById("commentsContainer")

            if (commentsContainer)
                commentsContainer.style.visibility = "visible"
        }

        renderComments(container, batch, entities, isReplies, pageName, apiKey)

        if (isReplies)
        {
            const nextToken = findContinuationToken(items)                              // When a comment has more replies than what fits in one response, load the next ones right after (up to a limit).

            if (nextToken)
                loadMoreReplies(container, pageName, apiKey, nextToken)
        }
    }
    //xhrComments.send('{ "context": { "client": { "clientName": "WEB", "clientVersion": "2.2022021" } }, "continuation": "'+token+'"}')                // This is the bare minimum to be able to get the comments list.
}

function renderComments(container, batch, entities, isReplies, pageName, apiKey)
{
    const mentionOf = name => name.startsWith("@") ? name : "@"+name
    const allText = batch.map(comment => comment.text || "").join("\n")

    let mentionPattern
    let mentionedNames = new Set()

    if (isReplies)                                                                      // Highlight all mentions to the listed usernames, to make it easier to find the reply message beginning.
    {
        const names = [...new Set(batch.map(comment => comment.author).filter(Boolean))]
                      .map(name => escapeHtml(mentionOf(name)).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
                      .sort((a, b) => b.length - a.length)                              // Longest first, so that "@bobby" isn't matched as "@bob" + "by".

        if (names.length)
        {
            mentionPattern = new RegExp("(?:"+ names.join("|") +")(?![\\p{L}\\p{N}_-])", "gu")        // A mention is only complete when the handle doesn't continue after it. E.g., "@carol" isn't a mention inside "@carolyn".
            mentionedNames = new Set(escapeHtml(allText).match(mentionPattern))
        }
    }

    for (const comment of batch)
    {
        let commentHtml = escapeHtml(comment.text || "")                                // The comment text is plain text, so it's escaped to avoid a comment being able to inject HTML into the page.

        if (mentionPattern)
            commentHtml = commentHtml.replace(mentionPattern, mention => "<span style='color: #999; user-select: none;'>"+ mention +"</span>")

        const commentTextContainer = container.createElement("div",
        {
            innerHTML: commentHtml,
            style: isReplies ? "border-top: 1px solid lightgray; margin-top: 10px; padding-top: 10px; margin-left: 60px;"
                             : "border-bottom: 1px solid lightgray; margin-bottom: 10px; padding-bottom: 10px;"
        })

        if (comment.isOwner && comment.author)                              // Highlight the channel owner's comments.
        {
            const authorName = commentTextContainer.createElement("div",
            {
                innerText: comment.author,
                style: "background-color: gray; color: white; font-weight: 500; font-size: 13px; user-select: none; width: max-content; padding: 2px 6px; border-radius: 10px; margin-bottom: 5px;"
            }, true)
        }
        else if (isReplies && comment.author && mentionedNames.has(escapeHtml(mentionOf(comment.author))))              // Display the reply author username when it's mentioned by someone
        {                                                                                                  // else, to make it easier to identify who the reply is directed to.
            const authorName = commentTextContainer.createElement("div",
            {
                innerText: comment.author,
                style: "font-weight: 500; font-size: 13px; user-select: none; margin-bottom: 5px;"
            }, true)
        }


        if (comment.replyToken || comment.embeddedReplies)
        {
            const showText = "▾ Show "+ (Number(comment.replyCount) == 1 ? "reply" : "replies")
            let isOpen = false

            const showRepliesButton = commentTextContainer.createElement("span",
            {
                style: "display: block; margin-top: 10px; color: #065fd4; font-weight: 500; cursor: pointer; font-size: 14px; user-select: none;",
                innerText: showText,
                onclick: function()
                {
                    repliesContainer.dataset.session = (+repliesContainer.dataset.session || 0) + 1            // Every click starts a new session, which cancels whatever is still loading from the previous one.

                    isOpen = !isOpen

                    if (isOpen)
                    {
                        this.innerText = "▴ Hide replies"

                        if (comment.embeddedReplies)                                                           // Some threads come with their replies already included.
                        {
                            const embedded = takeNewReplies(repliesContainer, comment.embeddedReplies.map(item => readComment(item, entities)).filter(Boolean))

                            renderComments(repliesContainer, embedded, entities, true, pageName, apiKey)
                        }

                        if (comment.replyToken)
                            loadMoreReplies(repliesContainer, pageName, apiKey, comment.replyToken)
                    }
                    else
                    {
                        this.innerText = showText

                        repliesContainer.innerHTML = ""
                        repliesContainer.ycbSeenIds = undefined
                        repliesContainer.ycbRepliesCount = 0
                        repliesContainer.ycbLastReplyId = undefined
                    }
                }
            })

            const repliesContainer = commentTextContainer.createElement("div")
        }
    }
}

function readComment(item, entities)
{
    const thread = item?.commentThreadRenderer
    const viewModel = [thread?.commentViewModel?.commentViewModel, item?.commentViewModel?.commentViewModel, item?.commentViewModel].find(model => model?.commentKey)

    let comment

    if (viewModel)                                                          // Current format: the thread only has references to the comment, whose data comes separately, in frameworkUpdates.
    {
        const entity = [viewModel.commentKey, viewModel.toolbarStateKey].flatMap(key => entities.get(key) || []).find(payload => payload.commentEntityPayload)

        comment = readCommentEntity(entity?.commentEntityPayload)
    }
    else                                                                    // Older format: the comment data comes inside the thread itself.
    {
        const renderer = thread?.comment?.commentRenderer || item?.commentRenderer

        if (renderer)
            comment = {
                id: renderer.commentId,
                text: renderer.contentText?.runs?.map(run => run.text).join("") ?? renderer.contentText?.simpleText,                   // Every line, link, text formatations, and even emojis, of each comment,
                author: renderer.authorText?.simpleText,                                                                               // are all in separated strings. This appends them all in one string.
                isOwner: renderer.authorIsChannelOwner,
                replyCount: renderer.replyCount
            }
    }

    if (!comment)
        return null

    const repliesRenderer = thread?.replies?.commentRepliesRenderer

    if (repliesRenderer)
    {
        const replyItems = [...(repliesRenderer.contents || []), ...(repliesRenderer.subThreads || [])]
        const embeddedReplies = replyItems.filter(replyItem => replyItem.commentThreadRenderer)

        comment.replyToken = findContinuationToken(replyItems)

        if (embeddedReplies.length)
            comment.embeddedReplies = embeddedReplies
    }

    return comment
}

function readCommentEntity(payload)
{
    if (!payload?.properties)
        return null

    return {
        id: payload.properties.commentId,
        text: payload.properties.content?.content,
        author: payload.author?.displayName,
        isOwner: payload.author?.isCreator,
        replyCount: payload.toolbar?.replyCount
    }
}

function indexEntities(mutations)                                           // Groups the comments' data by the key the threads use to reference them.
{
    const entities = new Map()

    for (const mutation of mutations || [])
    {
        if (!mutation?.entityKey || !mutation.payload)
            continue

        if (!entities.has(mutation.entityKey))
            entities.set(mutation.entityKey, [])

        entities.get(mutation.entityKey).push(mutation.payload)
    }

    return entities
}

function findContinuationToken(items)
{
    for (const item of items || [])
    {
        const command = item?.continuationItemRenderer?.continuationEndpoint
                        || item?.continuationItemRenderer?.button?.buttonRenderer?.command
                        || item?.continuationItemViewModel?.continuationCommand?.innertubeCommand

        for (const subCommand of [command, ...(command?.commandExecutorCommand?.commands || [])])
        {
            const token = subCommand?.continuationCommand?.token

            if (token)
                return token
        }
    }
}

function takeNewReplies(container, replies)                                 // Skips the replies that are already displayed in the container.
{
    const seenIds = container.ycbSeenIds || (container.ycbSeenIds = new Set())
    const newReplies = replies.filter(reply => !reply.id || !seenIds.has(reply.id))

    newReplies.forEach(reply => reply.id && seenIds.add(reply.id))

    container.ycbRepliesCount = (container.ycbRepliesCount || 0) + newReplies.length
    container.ycbLastReplyId = newReplies.filter(reply => reply.id).pop()?.id || container.ycbLastReplyId

    return newReplies
}

function loadMoreReplies(container, pageName, apiKey, token)
{
    const setting = parseInt(YCBsettings.maxAutoLoadedReplies)
    const limit = setting >= 1 ? setting : MAX_AUTO_LOADED_REPLIES                  // The setting, or the default if it isn't set or isn't a valid number.

    if ((container.ycbRepliesCount || 0) < limit)                                   // The replies are loaded page by page until the page which has the reply number "limit". After that, the thread continues on YouTube itself,
        loadCommentsOrReplies(container, pageName, apiKey, token, true)             // through a link to the last reply that was loaded.
    else if (commentsVideoId && container.ycbLastReplyId)
        container.createElement("a",
        {
            href: "https://www.youtube.com/watch?v="+ commentsVideoId +"&lc="+ encodeURIComponent(container.ycbLastReplyId),
            target: "_blank",
            rel: "noopener",
            innerText: "Continue this thread",
            style: "display: block; margin-top: 10px; margin-left: 60px; color: #065fd4; font-weight: 500; font-size: 14px;"
        })
}

function showRepliesError(container)
{
    if (!container.childElementCount)
        container.createElement("div", { innerText: "Couldn't load the replies.", style: "color: gray; font-size: 13px; margin-top: 10px; margin-left: 60px;" })
}

function escapeHtml(text)
{
    return String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
}

function extractAiSummary(html)
{
    // The AI-generated summary is a videoSummaryContentViewModel in the page's data, which has the summary text split in paragraphs.
    const summary = findKeyDeep(getInitialData(html), "videoSummaryContentViewModel")
    const paragraphs = (summary?.paragraphs || []).map(paragraph => (paragraph.videoSummaryParagraphViewModel || paragraph).text?.content).filter(Boolean)

    if (!paragraphs.length)                                                         // If the page data couldn't be parsed, look for the paragraphs directly in the page source.
        for (const match of html.matchAll(/"videoSummaryParagraphViewModel":\{"text":\{"content":"((?:[^"\\]|\\.)*)"/g))
            try { paragraphs.push(JSON.parse('"'+ match[1] +'"')) } catch (e) {}

    return paragraphs.join("\n\n").trim()
}

async function fetchFullAiSummary(videoUrl)
{
    // Does what YouTube's "Summarize the video" button, in the video's AI panel, does: sends the panel's continuation token for that suggested prompt to get_panel.

    if (!location.hostname.includes("youtube.com"))
        throw new Error("The full summary is only available while browsing youtube.com, as the request needs your YouTube login session.")

    // The request has to belong to the session of the page the user is on. The HTML that the background script fetched can come from a different, signed-out visitor, and YouTube then
    // answers as if the user was logged out. So the client context and the visitor id are read from the current page, and the panel's token is asked for with them.

    const pageSource = document.documentElement.innerHTML
    const fallbackVersion = pageSource.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/)?.[1] || "2.20261217.11.00"
    const context = extractInnertubeContext(pageSource) || { client: { clientName: "WEB", clientVersion: fallbackVersion } }
    const visitorData = context.client.visitorData || pageSource.match(/"visitorData":"([^"]+)"/)?.[1]

    if (visitorData)
        context.client.visitorData = visitorData

    const clientVersion = context.client.clientVersion || fallbackVersion

    const headers = await buildInnertubeHeaders(clientVersion, visitorData, extractUserSessionId(pageSource), pageSource.match(/"SESSION_INDEX":"?(\d+)"?/)?.[1])

    if (!headers.authorization)
        throw new Error("YouTube requires to be signed in to provide AI summaries.")

    const videoId = videoUrl.split(/v=|shorts[/]|youtu\.be[/]/)[1]?.split(/&|\?/)[0]

    if (!videoId)
        throw new Error("Couldn't find the video's id in its URL.")

    const watchContext = JSON.parse(JSON.stringify(context))                        // The AI panel is part of the watch screen, so the request has to say it comes from the video's watch page.

    watchContext.client.clientScreen = "WATCH"
    watchContext.client.mainAppWebInfo = Object.assign({}, watchContext.client.mainAppWebInfo, { graftUrl: "/watch?v="+ videoId })

    const nextResponse = await postInnertube("next", { context: watchContext, videoId: videoId }, headers)
    const nextLoggedOut = nextResponse.includes('"loggedOut":true')
    const summaryPrompt = parseInnertubeResponse(nextResponse).map(item => findSummarizePrompt(item)).find(Boolean)        // Only this response is used. The prompt in the HTML that the background script fetches is not, as that page can belong to a signed-out visitor.

    console.debug("YouTube Clickbait-Buster: next response", { loggedOut: nextLoggedOut, hasSummaryPrompt: !!summaryPrompt, mentionsAskPanel: nextResponse.includes("PAyouchat"), mentionsSuggestedPrompt: nextResponse.includes("suggestedPromptViewModel"), length: nextResponse.length })

    if (!summaryPrompt)
        throw new Error(nextLoggedOut ? "YouTube handled the page request as signed out, so it doesn't offer the AI summary." : "YouTube doesn't offer an AI summary for this video.")

    const body = { context: watchContext, continuation: summaryPrompt.token }

    if (summaryPrompt.clickTrackingParams)
        body.context.clickTracking = { clickTrackingParams: summaryPrompt.clickTrackingParams }

    const panelResponse = await postInnertube("get_panel", body, headers, videoUrl)

    console.debug("YouTube Clickbait-Buster: get_panel response", panelResponse)

    if (panelResponse.includes('"loggedOut":true'))
        throw new Error("YouTube handled the request as signed out, so it can't generate the summary.")

    const summary = extractFullSummary(parseInnertubeResponse(panelResponse))

    if (!summary)
        throw new Error("YouTube's answer didn't contain a summary.")

    return markdownToHtml(summary)
}

function extractInnertubeContext(html)                                              // Reads the JSON object of "INNERTUBE_CONTEXT" from the page's ytcfg, by matching its braces.
{
    const start = html.search(/"INNERTUBE_CONTEXT":\s*\{/)

    if (start < 0)
        return

    const first = html.indexOf("{", start)
    let depth = 0, inString = false

    for (let i = first; i < html.length; i++)
    {
        const char = html[i]

        if (inString)
        {
            if (char == "\\")  i++
            else if (char == '"')  inString = false
        }
        else if (char == '"')  inString = true
        else if (char == "{")  depth++
        else if (char == "}" && --depth == 0)
        {
            try
            {
                const context = JSON.parse(html.slice(first, i + 1))

                return context?.client ? context : undefined
            }
            catch (e) { return }
        }
    }
}

function findSummarizePrompt(data)
{
    if (!data)
        return

    const candidates = [...findAllKeyDeep(data, "suggestedPromptViewModel"), ...findAllKeyDeep(data, "chipData")]            // "chipData" is the older name of "suggestedPromptViewModel".
                        .map(node => ({ node: node, command: findContinuationCommand(node) }))
                        .filter(candidate => candidate.command)

    const summarize = candidates.find(candidate => /summar/i.test(JSON.stringify(candidate.node).replace(candidate.command.token, "")))      // On non-English interfaces the prompt's text won't match, so the first prompt is used instead.

    return (summarize || candidates[0])?.command
}

function findContinuationCommand(root)
{
    const stack = [root]

    while (stack.length)
    {
        const node = stack.pop()

        if (!node || typeof node != "object")
            continue

        if (node.continuationCommand?.token)
            return { token: node.continuationCommand.token, clickTrackingParams: node.clickTrackingParams }

        const children = Object.values(node)

        for (let i = children.length - 1; i >= 0; i--)
            stack.push(children[i])
    }
}

function findAllKeyDeep(root, key)                                                  // Like findKeyDeep, but returns every match, in document order.
{
    const found = []
    const stack = [root]

    while (stack.length)
    {
        const node = stack.pop()

        if (!node || typeof node != "object")
            continue

        if (key in node)
            found.push(node[key])

        const children = Object.values(node)

        for (let i = children.length - 1; i >= 0; i--)
            stack.push(children[i])
    }

    return found
}

async function buildInnertubeHeaders(clientVersion, visitorData, userSessionId, sessionIndex)
{
    const headers =
    {
        "content-type": "application/json",
        "x-goog-authuser": sessionIndex || "0",                                     // The index of the signed-in account.
        "x-origin": location.origin,
        "x-youtube-client-name": "1",
        "x-youtube-client-version": clientVersion
    }

    if (visitorData)
        headers["x-goog-visitor-id"] = visitorData

    const cookies = Object.fromEntries(document.cookie.split("; ").map(cookie => { const i = cookie.indexOf("="); return [cookie.slice(0, i), cookie.slice(i + 1)] }))
    const schemes = { "SAPISID": "SAPISIDHASH", "__Secure-1PAPISID": "SAPISID1PHASH", "__Secure-3PAPISID": "SAPISID3PHASH" }
    const timestamp = Math.floor(Date.now() / 1000)
    const parts = []

    for (const cookieName in schemes)                                               // YouTube proves the session with a SHA-1 of the user's session id, the timestamp, the cookie's value and the page's origin, one for each of these cookies.
    {                                                                               // The "_u" at the end says that the user's session id was included in the hash. Without it, the signature is invalid and YouTube answers as if the user was signed out.
        if (!cookies[cookieName])
            continue

        const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode((userSessionId ? userSessionId +" " : "") + timestamp +" "+ cookies[cookieName] +" "+ location.origin))
        const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("")

        parts.push(schemes[cookieName] +" "+ timestamp +"_"+ hex + (userSessionId ? "_u" : ""))
    }

    console.debug("YouTube Clickbait-Buster: request signed with", parts.map(part => part.split(" ")[0]), "| origin:", location.origin, "| user session id found:", !!userSessionId)

    if (parts.length)
    {
        headers.authorization = parts.join(" ")
        headers["x-youtube-bootstrap-logged-in"] = "true"
    }

    return headers
}

function extractUserSessionId(source)                                              // The user's session id from the page's ytcfg. It comes either on its own, or as the right part of "DATASYNC_ID", which is "<page id>||<user id>" (or just "<user id>||").
{
    const direct = source.match(/"USER_SESSION_ID":"([^"]+)"/)?.[1]

    if (direct)
        return direct

    const dataSyncId = source.match(/"DATASYNC_ID":"([^"]*)"/)?.[1]

    if (dataSyncId)
    {
        const [left, right] = dataSyncId.split("||")

        return right || left
    }
}

async function postInnertube(endpoint, body, headers, referrerUrl)
{
    let payload = JSON.stringify(body)
    const requestHeaders = Object.assign({}, headers)

    if (typeof CompressionStream != "undefined")                                    // YouTube's own client sends the body gzipped, with a content-encoding header saying so.
    {
        payload = await new Response(new Blob([payload]).stream().pipeThrough(new CompressionStream("gzip"))).blob()
        requestHeaders["content-encoding"] = "gzip"
    }

    const options = { method: "POST", headers: requestHeaders, body: payload, credentials: "include" }

    try { if (referrerUrl && new URL(referrerUrl).origin == location.origin) options.referrer = referrerUrl } catch (e) {}      // The real request comes from the video's page.

    const res = await fetch(location.origin +"/youtubei/v1/"+ endpoint +"?prettyPrint=false", options)

    if (!res.ok)
        throw new Error("YouTube refused the request (HTTP "+ res.status +").")

    return await res.text()
}

function parseInnertubeResponse(text)                                               // Returns a list of objects, as the response can be a single JSON, have a security prefix, or be one JSON per line.
{
    const cleaned = text.replace(/^\)\]\}'/, "").trim()

    try { return [JSON.parse(cleaned)] }
    catch (e) {}

    const objects = []

    for (const line of cleaned.split("\n"))
        try { if (line.trim()[0] == "{") objects.push(JSON.parse(line)) } catch (e) {}

    return objects
}

function extractFullSummary(objects)
{
    let summary

    for (const item of objects)                                                     // If the answer comes split in several objects, the last one is the most complete.
        summary = item?.onResponseReceivedCommand?.listMutationCommand?.operations?.operations?.[0]?.insertItemSectionContent?.contents?.[0]?.youChatItemViewModel?.text?.content || summary

    return summary
}

function markdownToHtml(markdown)                                                   // The answer is in Markdown. Its basic formatting is converted to HTML. The text is escaped first, so nothing in the answer can become an active HTML tag.
{
    const escapeHtml = text => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

    const inline = text =>
    {
        const codeSpans = []

        return escapeHtml(text)
                .replace(/`([^`]+)`/g, (match, code) => "\u0000" + (codeSpans.push('<code style="font-family: monospace; background: #8884; padding: 0 3px; border-radius: 3px;">' + code + "</code>") - 1) + "\u0000")      // Code spans are kept aside, so their content isn't formatted.
                .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" style="color: #3ea6ff;">$1</a>')
                .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")                            // Links that aren't http(s) are not made clickable, only their text is kept.
                .replace(/\*\*\*(.+?)\*\*\*/g, "<b><i>$1</i></b>")
                .replace(/(\*\*|__)(.+?)\1/g, "<b>$2</b>")
                .replace(/~~(.+?)~~/g, "<s>$1</s>")
                .replace(/(^|[^*\w])\*(?!\s)(.+?)(?<!\s)\*(?!\*)/g, "$1<i>$2</i>")
                .replace(/(^|[^_\w])_(?!\s)(.+?)(?<!\s)_(?!\w)/g, "$1<i>$2</i>")
                .replace(/\u0000(\d+)\u0000/g, (match, index) => codeSpans[index])
    }

    const html = []
    let paragraph = []
    let listType = null

    const closeParagraph = () =>
    {
        if (paragraph.length)
            html.push('<p style="margin: 0 0 10px;">' + paragraph.map(inline).join("<br>") + "</p>")

        paragraph = []
    }

    const closeList = () =>
    {
        if (listType)
            html.push("</" + listType + ">")

        listType = null
    }

    for (const line of markdown.replace(/\u0000/g, "").replace(/\r\n?/g, "\n").split("\n"))
    {
        const heading = line.match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/)
        const item = line.match(/^\s*(?:[*+-]|(\d+)[.)])\s+(.+)$/)

        if (!line.trim())
            closeParagraph()                                                        // A blank line ends a paragraph, but not a list, as the items of a list can be separated by blank lines.
        else if (heading)
        {
            closeParagraph()
            closeList()

            html.push('<p style="margin: 12px 0 6px;"><b>' + inline(heading[1]) + "</b></p>")
        }
        else if (item)
        {
            const type = item[1] ? "ol" : "ul"

            closeParagraph()

            if (listType != type)
            {
                closeList()

                html.push("<" + type + (item[1] ? ' start="' + item[1] + '"' : "") + ' style="margin: 0 0 10px; padding-left: 24px; list-style: ' + (item[1] ? "decimal" : "disc") + ';">')

                listType = type
            }

            html.push("<li>" + inline(item[2]) + "</li>")
        }
        else
        {
            closeList()

            paragraph.push(line.trim())
        }
    }

    closeParagraph()
    closeList()

    return html.join("")
}

function getInitialData(html)
{
    return getPageData(html, "ytInitialData")
}

function getPageData(html, name)                                                // The JSON that comes inside the page's source, in a variable like ytInitialData or ytInitialPlayerResponse.
{
    try
    {
        const desktopData = html.match(/ytInitialData(?:"\])?\s*=\s*(\{.+?\});\s*<\/script>/s)

        if (desktopData)
            return JSON.parse(desktopData[1])

        const literalStart = html.search(/ytInitialData\s*=\s*'/)                   // On mobile, the data comes as a string literal, with the JSON characters hex-escaped (\x22 for quotes, etc).

        if (literalStart >= 0)
        {
            const start = html.indexOf("'", literalStart) + 1
            let end = start

            while (end < html.length && html[end] != "'")
                end += html[end] == "\\" ? 2 : 1

            const json = html.slice(start, end).replace(/\\x([0-9a-f]{2})/gi, "\\u00$1").replaceAll("\\'", "'")

            return JSON.parse(JSON.parse('"'+ json +'"'))
        }
    }
    catch (e) {}
}

function findKeyDeep(root, key)                                                     // Finds the first object property with the given name, in document order, no matter how deep it is.
{
    const stack = [root]

    while (stack.length)
    {
        const node = stack.pop()

        if (!node || typeof node != "object")
            continue

        if (key in node)
            return node[key]

        const children = Object.values(node)

        for (let i = children.length - 1; i >= 0; i--)
            stack.push(children[i])
    }
}

function extendFunctions()
{
    Node.prototype.createElement = function(name, attributesObj, insertBeforeFirst) { return createElement(name, attributesObj, this, insertBeforeFirst) }
}

function createElement(name, attributesObj, container, insertBeforeFirst)
{
    const element = document.createElement(name)

    let atributesNames = []

    if (attributesObj)
        atributesNames = Object.getOwnPropertyNames(attributesObj)

    for (let i=0; i < atributesNames.length; i++)
        element[atributesNames[i]] = attributesObj[atributesNames[i]]

    if (container)
    {
        if (insertBeforeFirst)
            container.insertBefore(element, container.firstChild)
        else
            container.appendChild(element)
    }

    return element
}

async function makeRequest(url, data)
{
    if (browser?.runtime?.id)                                       // The extension's messaging channel is only available when this code runs as a content script in its isolated world, and while the extension is still loaded.
    {
        try
        {
            return await browser.runtime.sendMessage
            ({
                from: "YCB-Content",
                url: url,
                data: data
            })
        }
        catch (e)                                                   // E.g. "Extension context invalidated", after the extension is reloaded or updated without refreshing the tab.
        {
            console.warn("YouTube Clickbait-Buster: the background request failed, falling back to a direct request.", e)
        }
    }

    // Fallback: request straight from the page. This works for same-origin URLs (e.g. youtube.com pages from www.youtube.com), but not for cross-origin ones, as those are blocked by CORS.
    const res = await fetch(url, data ? { method: "POST", body: data } : undefined)

    return await res.text()
}
