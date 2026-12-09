const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./DiagnosticsView-CSI-ADJh.js","./Modal-BLba4cBa.js","./ErrorReporter-BjU8If5s.js","./ErrorReporter-CkkKVcRy.css","./JobQueue--CsXrdB5.js","./Metrics-w_iKZAeB.js","./rolldown-runtime-P3Pd_6ND.js"])))=>i.map(i=>d[i]);
import{m as e}from"./ErrorReporter-BjU8If5s.js";import{t}from"./Modal-BLba4cBa.js";import{Ct as n,bt as r}from"./PlayerUIUpdates-DAnYq-SU.js";import{a as i,u as a}from"./Playlist-CaXMDeVy.js";import{t as o}from"./preload-helper-D7y4uOmu.js";i(`<!-- info: loaded with its tool (ui/menus/core/Templates.js) -->
<template id="info-content-template">
    <div class="info-loading flex flex-col items-center justify-center py-xl">
        <div class="loading-spinner mb-md"></div>
        <div class="text-secondary">Loading video information...</div>
    </div>
    <div class="info-modal-content hidden">
        <!-- File Properties -->
        <div class="info-section">
            <div class="info-section-header">
                <svg width="16" height="16" fill="currentColor">
                    <use href="assets/icons/sprite.svg#icon-file"></use>
                </svg>
                <h3 class="info-section-title">File Properties</h3>
            </div>
            <div class="info-grid">
                <div class="info-row">
                    <span class="info-label">Source</span>
                    <div class="info-value-group">
                        <span class="info-value truncate" data-key="source" title="" style="max-width: 220px;">Local
                            File</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="source">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row">
                    <span class="info-label">Filename</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="filename">video.mp4</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="filename">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row">
                    <span class="info-label">Format</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="format">MP4</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="format">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row">
                    <span class="info-label">MIME Type</span>
                    <div class="info-value-group">
                        <span class="info-value font-mono text-xs" data-key="mimeType">video/mp4</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="mimeType">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row">
                    <span class="info-label">Size</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="size">12.5 MB</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="size">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row">
                    <span class="info-label">Duration</span>
                    <div class="info-value-group">
                        <span class="info-value font-mono" data-key="duration">--:--:--</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="duration">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
            </div>
        </div>

        <!-- Metadata Tags (hidden if no metadata) -->
        <div class="info-section info-section-metadata hidden" data-section="metadata">
            <div class="info-section-header">
                <svg width="16" height="16" fill="currentColor">
                    <use href="assets/icons/sprite.svg#icon-tag"></use>
                </svg>
                <h3 class="info-section-title">Metadata Tags</h3>
            </div>
            <div class="info-grid">
                <div class="info-row" data-row="metaTitle">
                    <span class="info-label">Title</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="metaTitle">—</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="metaTitle">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row" data-row="metaArtist">
                    <span class="info-label">Artist</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="metaArtist">—</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="metaArtist">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row" data-row="metaAlbum">
                    <span class="info-label">Album</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="metaAlbum">—</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="metaAlbum">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row" data-row="metaDate">
                    <span class="info-label">Date</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="metaDate">—</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="metaDate">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row" data-row="metaComment">
                    <span class="info-label">Comment</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="metaComment">—</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="metaComment">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row" data-row="metaGenre">
                    <span class="info-label">Genre</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="metaGenre">—</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="metaGenre">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row" data-row="metaTrack">
                    <span class="info-label">Track #</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="metaTrack">—</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="metaTrack">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row" data-row="metaEncoder">
                    <span class="info-label">Encoder</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="metaEncoder">—</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="metaEncoder">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <!-- Cover Art -->
                <div class="info-row info-row-cover hidden" data-row="coverArt">
                    <span class="info-label">Cover Art</span>
                    <div class="info-value-group">
                        <img class="info-cover-art" data-key="coverArt" src="" alt="Cover Art"
                            style="max-width: 80px; max-height: 80px; border-radius: 4px; display: none;" />
                    </div>
                </div>
            </div>
        </div>

        <!-- Video Stream -->
        <div class="info-section">
            <div class="info-section-header">
                <svg width="16" height="16" fill="currentColor">
                    <use href="assets/icons/sprite.svg#icon-video"></use>
                </svg>
                <h3 class="info-section-title">Video Stream</h3>
                <span class="info-track-count text-muted text-xs" data-key="videoTrackCount"></span>
            </div>
            <div class="info-grid">
                <div class="info-row">
                    <span class="info-label">Codec</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="videoCodec">H.264</span>
                        <span class="info-value-sub font-mono text-xs text-muted"
                            data-key="videoCodecString">avc1.4d401f</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="videoCodec">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row">
                    <span class="info-label">Codec Params</span>
                    <div class="info-value-group">
                        <span class="info-value font-mono text-xs text-muted" data-key="videoCodecParam">—</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="videoCodecParam">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row">
                    <span class="info-label">Decode Support</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="videoCanDecode">—</span>
                    </div>
                </div>
                <div class="info-row">
                    <span class="info-label">Resolution</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="resolution">1920x1080</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="resolution">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row">
                    <span class="info-label">Aspect Ratio</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="aspectRatio">16:9</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="aspectRatio">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row">
                    <span class="info-label">Pixel Aspect Ratio</span>
                    <div class="info-value-group">
                        <span class="info-value text-muted" data-key="pixelAspectRatio">1:1</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="pixelAspectRatio">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row">
                    <span class="info-label">Coded Resolution</span>
                    <div class="info-value-group">
                        <span class="info-value text-muted" data-key="codedResolution">1920x1088</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="codedResolution">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row">
                    <span class="info-label">Frame Rate</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="fps">30 fps</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="fps">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row">
                    <span class="info-label">Frame Count</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="frameCount">—</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="frameCount">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row">
                    <span class="info-label">Bitrate</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="videoBitrate">5.2 Mbps</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="videoBitrate">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row">
                    <span class="info-label">Rotation</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="rotation">0°</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="rotation">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row">
                    <span class="info-label">HDR</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="hdr">No</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="hdr">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row">
                    <span class="info-label">Color Space</span>
                    <div class="info-value-group">
                        <span class="info-value text-muted" data-key="colorSpace">—</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="colorSpace">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
            </div>
        </div>

        <!-- Audio Stream -->
        <div class="info-section">
            <div class="info-section-header">
                <svg width="16" height="16" fill="currentColor">
                    <use href="assets/icons/sprite.svg#icon-headphones"></use>
                </svg>
                <h3 class="info-section-title">Audio Stream</h3>
                <span class="info-track-count text-muted text-xs" data-key="audioTrackCount"></span>
            </div>
            <div class="info-grid">
                <div class="info-row">
                    <span class="info-label">Codec</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="audioCodec">AAC</span>
                        <span class="info-value-sub font-mono text-xs text-muted"
                            data-key="audioCodecString">mp4a.40.2</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="audioCodec">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row">
                    <span class="info-label">Codec Params</span>
                    <div class="info-value-group">
                        <span class="info-value font-mono text-xs text-muted" data-key="audioCodecParam">—</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="audioCodecParam">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row">
                    <span class="info-label">Decode Support</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="audioCanDecode">—</span>
                    </div>
                </div>
                <div class="info-row">
                    <span class="info-label">Channels</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="channels">Stereo (2)</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="channels">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row">
                    <span class="info-label">Sample Rate</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="sampleRate">48 kHz</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="sampleRate">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row">
                    <span class="info-label">Bitrate</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="audioBitrate">—</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="audioBitrate">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="info-row">
                    <span class="info-label">Language</span>
                    <div class="info-value-group">
                        <span class="info-value" data-key="language">English (eng)</span>
                        <button class="info-copy-btn copy-btn" title="Copy" data-copy="language">
                            <svg width="12" height="12" fill="currentColor">
                                <use href="assets/icons/sprite.svg#icon-copy"></use>
                            </svg>
                        </button>
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>

<!-- Info Footer Template -->
<template id="info-footer-template">
    <div class="info-footer-container flex-between items-center w-full gap-md">
        <!-- Status Area (Left) -->
        <div class="info-footer-status flex-1">
            <div class="success-message hidden text-success text-sm font-bold flex items-center gap-xs">
                <svg width="14" height="14" fill="currentColor">
                    <use href="assets/icons/sprite.svg#icon-check"></use>
                </svg>
                <span>Copied to clipboard</span>
            </div>
        </div>
        <!-- Action Buttons (Right) -->
        <div class="action-buttons flex gap-sm flex-shrink-0">
            <button class="btn jellyjump-btn-small diagnostics-btn" style="min-width: max-content;" title="About this device and build, for a bug report">Diagnostics</button>
            <button class="btn jellyjump-btn-small copy-all-btn" title="Copy All Info" aria-label="Copy All Info">
                <svg width="16" height="16" fill="currentColor">
                    <use href="assets/icons/sprite.svg#icon-copy"></use>
                </svg>
            </button>
        </div>
    </div>
</template>
`);function s(e){let t=Math.floor(e||0),n=Math.floor(t/3600),r=Math.floor(t%3600/60),i=t%60,a=e=>String(e).padStart(2,`0`);return n?`${n}:${a(r)}:${a(i)}`:`${r}:${a(i)}`}var c=class{static async init(i,c){let l=document.getElementById(`info-content-template`),u=document.getElementById(`info-footer-template`);if(!l)return;let d=new t({maxWidth:`600px`});d.setTitle(`Video Information`),d.setBody(l.content.cloneNode(!0)),u&&d.setFooter(u.content.cloneNode(!0));let f=d.modal,p=f.querySelector(`.info-loading`),m=f.querySelector(`.info-modal-content`),h=f.querySelectorAll(`.copy-btn`),g=f.querySelector(`.copy-all-btn`);f.querySelector(`.diagnostics-btn`)?.addEventListener(`click`,async()=>{let{DiagnosticsView:e}=await o(async()=>{let{DiagnosticsView:e}=await import(`./DiagnosticsView-CSI-ADJh.js`);return{DiagnosticsView:e}},__vite__mapDeps([0,1,2,3,4,5,6]),import.meta.url);e.open()}),d.open();try{if(i.isYouTube){let e=c.player,t=e?.capabilities?.canvasFrames===!1&&e?.duration>0,n={source:i.url||`Unknown`,filename:i.title,format:`YouTube`,mimeType:`text/html`,size:`N/A`,duration:t?s(e.duration):`N/A`,metaTitle:i.title||`N/A`,metaArtist:`N/A`,metaAlbum:`N/A`,metaDate:`N/A`,metaComment:`Video ID ${i.youtubeId}`+(i.youtubeStart?`, starts at ${i.youtubeStart}s`:``),videoCodec:`N/A`,videoCodecString:`N/A`,resolution:`N/A`,aspectRatio:`N/A`,codedResolution:`N/A`,fps:`N/A`,frameCount:`N/A`,videoBitrate:`N/A`,rotation:`N/A`,hdr:`N/A`,colorSpace:`N/A`,videoTrackCount:``,audioCodec:`N/A`,audioCodecString:`N/A`,channels:`N/A`,sampleRate:`N/A`,audioBitrate:`N/A`,language:`N/A`,audioTrackCount:``};p&&p.classList.add(`hidden`),m&&m.classList.remove(`hidden`),Object.keys(n).forEach(e=>{let t=f.querySelector(`[data-key="${e}"]`);if(!t)return;t.textContent=n[e];let r=t.parentElement.querySelector(`.copy-btn`);r&&(r.dataset.value=n[e]),e===`source`&&(t.title=n[e])}),d.body&&(d.body.dataset.rawInfo=JSON.stringify(n));return}if(i.isStream||i.isLive){let e=c.player&&c.player.src===i.url,t=`N/A`;if(e&&c.player.videoElement){let e=c.player.videoElement;e.videoWidth&&(t=`${e.videoWidth}x${e.videoHeight}`)}let n={source:i.url||`Unknown`,filename:i.title,format:`Stream (HLS/M3U8)`,mimeType:i.mimeType||`application/vnd.apple.mpegurl`,size:`N/A`,duration:`LIVE`,metaTitle:`N/A`,metaArtist:`N/A`,metaAlbum:`N/A`,metaDate:`N/A`,metaComment:`N/A`,videoCodec:`N/A`,videoCodecString:`N/A`,resolution:t,aspectRatio:`N/A`,codedResolution:`N/A`,fps:`N/A`,frameCount:`N/A`,videoBitrate:`N/A`,rotation:`N/A`,hdr:`N/A`,colorSpace:`N/A`,videoTrackCount:``,audioCodec:`N/A`,audioCodecString:`N/A`,channels:`N/A`,sampleRate:`N/A`,audioBitrate:`N/A`,language:`N/A`,audioTrackCount:``};p&&p.classList.add(`hidden`),m&&m.classList.remove(`hidden`),Object.keys(n).forEach(e=>{let t=f.querySelector(`[data-key="${e}"]`);if(t){t.textContent=n[e];let r=t.parentElement.querySelector(`.copy-btn`);r&&(r.dataset.value=n[e]),e===`source`&&(t.title=n[e])}}),d.body&&(d.body.dataset.rawInfo=JSON.stringify(n));return}if(await c.ensureMetadata(i),!d.overlay)return;let t=(e,t=1)=>{if(e===0)return`0 Bytes`;let n=1024,r=t<0?0:t,i=[`Bytes`,`KB`,`MB`,`GB`,`TB`],a=Math.floor(Math.log(e)/Math.log(n));return parseFloat((e/n**a).toFixed(r))+` `+i[a]},o=`Unknown`;if(i.fileSize)o=t(i.fileSize);else if(i.file)o=t(i.file.size);else if(i.url)try{let e=(await fetch(i.url,{method:`HEAD`})).headers.get(`content-length`);e&&(o=t(parseInt(e)))}catch{o=`Unknown`}let l=`Unknown`,u=`Unknown`;i.videoInfo&&(i.videoInfo.fps&&(l=`${i.videoInfo.fps} fps`),i.videoInfo.bitrate&&(u=`${(i.videoInfo.bitrate/1e6).toFixed(1)} Mbps`));let h=i.fileType||(i.file?i.file.type:`Unknown`),g=h===`Unknown`?`Unknown`:h.split(`/`)[0],_=i.isLocal?`Local File`:i.url||`Unknown`,v=i.videoInfo?((e,t)=>{if(!e||!t)return`N/A`;let n=(e,t)=>t?n(t,e%t):e,r=n(e,t),i=e/r,a=t/r,o=e/t;return Math.abs(o-16/9)<.01?`16:9`:Math.abs(o-4/3)<.01?`4:3`:Math.abs(o-21/9)<.01?`21:9`:Math.abs(o-9/16)<.01?`9:16`:Math.abs(o-1)<.01?`1:1`:`${i}:${a}`})(i.videoInfo.width,i.videoInfo.height):`N/A`,y=i.videoTracks?`(${i.videoTracks.length} track${i.videoTracks.length===1?``:`s`})`:``,b=i.audioTracks?`(${i.audioTracks.length} track${i.audioTracks.length===1?``:`s`})`:``,x={title:null,artist:null,album:null,date:null,comment:null,genre:null,track:null,encoder:null},S=null,C=`N/A`,w=`N/A`,T=`N/A`,E=i.videoInfo?i.videoInfo.hasHDR:!1,D=`N/A`,O=`N/A`,k=`N/A`,A=`N/A`,j=`N/A`;try{let t=await a.sourceForReading(i),o;o=typeof t==`string`?new r.UrlSource(t):new r.BlobSource(t);let s=new r.Input({source:o,formats:r.ALL_FORMATS});try{let t=await s.getMetadataTags();if(t&&(x.title=t.title||null,x.artist=t.artist||null,x.album=t.album||null,x.date=t.date||null,x.comment=t.comment||null,x.genre=t.genre||null,x.track=t.track||null,x.encoder=t.encoder||t.raw?.ENCODER||t.raw?.encoder||null,t.images&&t.images.length>0))try{let e=t.images[0];if(e.data){let t=new Blob([e.data],{type:e.mimeType||`image/jpeg`});S=URL.createObjectURL(t)}}catch(t){e.warn(`Failed to extract cover art:`,t)}let r=await s.getPrimaryVideoTrack();if(r){try{let e=await r.computePacketStats();e&&e.packetCount&&(C=e.packetCount.toLocaleString())}catch(t){e.warn(`Failed to compute video packet stats:`,t)}try{let e=await r.getColorSpace();if(e){let t=[];e.primaries&&t.push(e.primaries),e.matrix&&t.push(e.matrix),e.transfer&&t.push(e.transfer),t.length>0&&(T=t.join(` / `))}}catch(t){e.warn(`Failed to get color space:`,t)}try{E=await r.hasHighDynamicRange()}catch{}try{D=await r.getCodecParameterString()||`N/A`}catch(t){e.warn(`Failed to get video codec param:`,t)}try{k=await r.canDecode()?`✅ Supported`:`❌ Not Supported`}catch{k=`❓ Unknown`}try{let e=r.pixelAspectRatio;e&&(j=e.num===1&&e.den===1?`1:1 (Square Pixels)`:`${e.num}:${e.den}`)}catch(t){e.warn(`Failed to get pixel aspect ratio:`,t)}}let i=await s.getPrimaryAudioTrack();if(i){try{let e=await i.getAverageBitrate()||(await i.computePacketStats(50)).averageBitrate;e&&(w=`${Math.round(e/1e3)} kbps`)}catch(t){e.warn(`Failed to determine audio bitrate:`,t)}try{O=await i.getCodecParameterString()||`N/A`}catch(t){e.warn(`Failed to get audio codec param:`,t)}try{await n([i]),A=await i.canDecode()?`✅ Supported`:`❌ Not Supported`}catch{A=`❓ Unknown`}}}finally{if(s&&typeof s.dispose==`function`)try{s.dispose()}catch{}}}catch(t){e.warn(`Failed to fetch extended metadata:`,t)}let M={source:_,filename:i.title,format:g,mimeType:h,size:o,duration:i.duration||`Unknown`,metaTitle:x.title||`—`,metaArtist:x.artist||`—`,metaAlbum:x.album||`—`,metaDate:x.date||`—`,metaComment:x.comment||`—`,metaGenre:x.genre||`—`,metaTrack:x.track||`—`,metaEncoder:x.encoder||`—`,coverArt:S,videoCodec:i.videoInfo?i.videoInfo.codec.toUpperCase():`N/A`,videoCodecString:i.videoInfo?i.videoInfo.codec:`N/A`,resolution:i.videoInfo?`${i.videoInfo.width}x${i.videoInfo.height}`:`N/A`,aspectRatio:v,pixelAspectRatio:j,codedResolution:i.videoInfo?`${i.videoInfo.codedWidth}x${i.videoInfo.codedHeight}`:`N/A`,fps:l,frameCount:C,videoBitrate:u,rotation:i.videoInfo?`${i.videoInfo.rotation}°`:`N/A`,hdr:E?`Yes`:`No`,colorSpace:T,videoCodecParam:D,videoCanDecode:k,videoTrackCount:y,audioCodec:i.audioInfo?i.audioInfo.codec.toUpperCase():`N/A`,audioCodecString:i.audioInfo?i.audioInfo.codec:`N/A`,channels:i.audioInfo?i.audioInfo.channels===2?`Stereo (2)`:i.audioInfo.channels===1?`Mono (1)`:`${i.audioInfo.channels} Channels`:`N/A`,sampleRate:i.audioInfo?`${(i.audioInfo.sampleRate/1e3).toFixed(1)} kHz`:`N/A`,audioBitrate:w,language:i.audioInfo?i.audioInfo.languageCode===`und`?`Undetermined`:i.audioInfo.languageCode:`N/A`,audioCodecParam:O,audioCanDecode:A,audioTrackCount:b};p&&p.classList.add(`hidden`),m&&m.classList.remove(`hidden`),Object.keys(M).forEach(e=>{let t=f.querySelector(`[data-key="${e}"]`);if(t){t.textContent=M[e];let n=t.parentElement.querySelector(`.copy-btn`);n&&(n.dataset.value=M[e]),e===`source`&&(t.title=M[e])}}),d.body&&(d.body.dataset.rawInfo=JSON.stringify(M));let N=x.title||x.artist||x.album||x.date||x.comment||x.genre||x.track||x.encoder||S,P=f.querySelector(`[data-section="metadata"]`);if(P&&N&&(P.classList.remove(`hidden`),[`metaTitle`,`metaArtist`,`metaAlbum`,`metaDate`,`metaComment`,`metaGenre`,`metaTrack`,`metaEncoder`].forEach(e=>{let t=P.querySelector(`[data-row="${e}"]`);if(t){let n=M[e];n&&n!==`—`||t.classList.add(`hidden`)}}),S)){let e=P.querySelector(`[data-row="coverArt"]`),t=P.querySelector(`[data-key="coverArt"]`);e&&t&&(e.classList.remove(`hidden`),t.src=S,t.style.display=`block`)}}catch(t){e.error(`Failed to load video info:`,t),p&&p.classList.add(`hidden`),m&&m.classList.remove(`hidden`)}let _=(e=`Copied to clipboard`)=>{let t=f.querySelector(`.success-message`);t&&(t.querySelector(`span`).textContent=e,t.classList.remove(`hidden`),setTimeout(()=>{t.classList.add(`hidden`)},2e3))};h.forEach(t=>{t.addEventListener(`click`,async()=>{let n=t.dataset.value;if(n)try{await navigator.clipboard.writeText(n),_(`Copied to clipboard`)}catch(t){e.error(`Failed to copy:`,t)}})}),g&&g.addEventListener(`click`,async()=>{try{let e=JSON.parse(d.body.dataset.rawInfo||`{}`),t=`Video Information
-----------------
Filename: ${e.filename}
Format: ${e.format}
MIME Type: ${e.mimeType}
Size: ${e.size}
Duration: ${e.duration}

Video Stream
------------
Codec: ${e.videoCodec} (${e.videoCodecString})
Resolution: ${e.resolution} (Coded: ${e.codedResolution})
Pixel Aspect Ratio: ${e.pixelAspectRatio}
Frame Rate: ${e.fps}
Bitrate: ${e.videoBitrate}
Rotation: ${e.rotation}
HDR: ${e.hdr}
Color Space: ${e.colorSpace}
Frame Count: ${e.frameCount}
${e.videoTrackCount?`Tracks: ${e.videoTrackCount}`:``}
${e.metaTitle&&e.metaTitle!==`—`?`
Metadata Tags
-------------
Title: ${e.metaTitle}
Artist: ${e.metaArtist}
Album: ${e.metaAlbum}
Date: ${e.metaDate}
Comment: ${e.metaComment}`:``}

Audio Stream
------------
Codec: ${e.audioCodec} (${e.audioCodecString})
Channels: ${e.channels}
Sample Rate: ${e.sampleRate}
Bitrate: ${e.audioBitrate}
Language: ${e.language}
${e.audioTrackCount?`Tracks: ${e.audioTrackCount}`:``}
`;await navigator.clipboard.writeText(t),_(`All info copied`)}catch(t){e.error(`Failed to copy all:`,t)}})}};export{c as InfoMenu};
//# sourceMappingURL=InfoMenu-Hmrmc8tR.js.map