
(async ()=>
{
    // Load all YouTube Clickbait-Buster's settings. All these functions are imported from the utils.js script.
    await loadYCBsettings()

    const numberChunkColumnsInput = document.getElementById("numberChunkColumns")
    const fullTitlesInput = document.getElementById("fullTitles")
    const sortByTopCommentsInput = document.getElementById("sortByTopComments")
    const preferredTranscriptLanguageInput = document.getElementById("preferredTranscriptLanguage")
    const dimmWatchedVideosInput = document.getElementById("dimmWatchedVideos")
    const maxAutoLoadedRepliesInput = document.getElementById("maxAutoLoadedReplies")
    const fullHeightStoryboardInput = document.getElementById("fullHeightStoryboard")

    /* Display the current settings values */
    numberChunkColumnsInput.value = YCBsettings.numberChunkColumns
    fullTitlesInput.checked = YCBsettings.fullTitles
    sortByTopCommentsInput.checked = YCBsettings.sortByTopComments
    preferredTranscriptLanguageInput.value = YCBsettings.preferredTranscriptLanguage
    dimmWatchedVideosInput.checked = YCBsettings.dimmWatchedVideos
    fullHeightStoryboardInput.checked = YCBsettings.fullHeightStoryboard
    maxAutoLoadedRepliesInput.value = YCBsettings.maxAutoLoadedReplies ?? ""                // Blank means the default.

    /* Save the settings when changed */
    numberChunkColumnsInput.onchange = function() { YCBsettings.numberChunkColumns = this.value; saveSettings() }
    fullTitlesInput.onchange = function() { YCBsettings.fullTitles = this.checked; saveSettings() }
    sortByTopCommentsInput.onchange = function() { YCBsettings.sortByTopComments = this.checked; saveSettings() }
    preferredTranscriptLanguageInput.onchange = function() { YCBsettings.preferredTranscriptLanguage = this.value; saveSettings() }
    dimmWatchedVideosInput.onchange = function() { YCBsettings.dimmWatchedVideos = this.checked; saveSettings() }
    fullHeightStoryboardInput.onchange = function() { YCBsettings.fullHeightStoryboard = this.checked; saveSettings() }
    maxAutoLoadedRepliesInput.onchange = function()
    {
        const value = parseInt(this.value)

        if (value >= 1)
            YCBsettings.maxAutoLoadedReplies = value
        else                                                                                // Blank, zero, negative or not a number: go back to the default.
        {
            delete YCBsettings.maxAutoLoadedReplies
            this.value = ""
        }

        saveSettings()
    }

})()
