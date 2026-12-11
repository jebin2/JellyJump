import{i as e,m as t,r as n}from"./ErrorReporter-C677qB62.js";import{a as r,s as i}from"./Playlist-TY1-8pFQ.js";import{_ as a,c as o,d as s,f as c,g as l,h as u,l as d,m as f,p,s as m,t as h,u as g,v as _}from"./MediaProcessor-ny42UiVt.js";import{ct as v}from"./PlayerUIUpdates-DXiXODSo.js";import{t as y}from"./CustomDropdown-CVU7lC-h.js";import{t as b}from"./MenuJob-CbmFPqgw.js";import{n as x}from"./html-DFFdFZxp.js";r(`<!-- tracks: loaded with its tool (ui/menus/core/Templates.js) -->
<!-- Track Management Content Template -->
<template id="track-management-content-template">
    <div class="source-filename text-sm text-muted mb-md font-mono break-all"></div>

    <!-- Loading State -->
    <div class="tracks-loading flex flex-col items-center justify-center p-xl text-muted">
        <div class="spinner-md border-4 border-current border-t-transparent rounded-full w-8 h-8 animate-spin mb-sm">
        </div>
        <span>Scanning media tracks...</span>
    </div>

    <div class="tracks-content hidden">
        <div class="track-section video-tracks-section">
            <h4 class="track-section-title flex items-center gap-sm mb-sm font-bold">
                <span>📹 Video Tracks</span>
                <span class="track-count badge bg-primary text-white text-xs px-xs rounded-full">0</span>
            </h4>
            <div class="track-list video-track-list grid gap-sm">
                <!-- Video tracks injected here -->
                <div class="no-tracks-message text-muted text-sm italic hidden">No video tracks available
                </div>
            </div>
        </div>

        <div class="track-section audio-tracks-section mt-lg">
            <h4 class="track-section-title flex items-center gap-sm mb-sm font-bold">
                <span>🎵 Audio Tracks</span>
                <span class="track-count badge bg-primary text-white text-xs px-xs rounded-full">0</span>
            </h4>
            <div class="track-list audio-track-list grid gap-sm">
                <!-- Audio tracks injected here -->
                <div class="no-tracks-message text-muted text-sm italic hidden">No audio tracks available
                </div>
            </div>
        </div>
    </div>
</template>

<!-- Track Management Footer Template -->
<template id="track-management-footer-template">
    <div class="track-footer-container flex-between items-center w-full gap-md">
        <!-- Status Area (Left) -->
        <div class="track-footer-status flex-1">
            <div class="progress-section hidden flex items-center gap-sm">
                <div class="spinner-sm border-2 border-current border-t-transparent rounded-full w-4 h-4 animate-spin">
                </div>
                <span class="progress-status text-sm font-mono text-primary">Processing...</span>
                <span class="progress-percentage text-sm font-bold text-accent">0%</span>
            </div>
            <div class="error-message hidden text-danger text-sm"></div>
            <div class="success-message hidden text-success text-sm font-bold">✓ Added to playlist</div>
        </div>
        <!-- Action Buttons (Right) -->
        <div class="action-buttons flex gap-sm flex-shrink-0">
            <!-- No redundant close button here -->
        </div>
    </div>
</template>

<template id="track-card-template">
    <div class="track-card tool-card">
        <div class="tool-card-header">
            <span class="track-title tool-card-title">Track #<span class="track-index">1</span></span>
            <div class="track-actions flex gap-xs items-center">
                <!-- Speed Menu -->
                <div class="jellyjump-menu-btn mb-speed-dropdown-container">
                    <button class="btn jellyjump-btn-small mb-speed-dropdown-btn" data-speed-btn aria-label="Speed"
                        aria-haspopup="true" aria-expanded="false" title="Playback Speed">
                        1x
                    </button>
                    <div class="jellyjump-menu mb-speed-dropdown" data-speed-menu role="menu">
                        <div class="jellyjump-menu-item" data-value="0.25" role="menuitem" tabindex="0">0.25x</div>
                        <div class="jellyjump-menu-item" data-value="0.5" role="menuitem" tabindex="0">0.5x</div>
                        <div class="jellyjump-menu-item" data-value="0.75" role="menuitem" tabindex="0">0.75x</div>
                        <div class="jellyjump-menu-item active" data-value="1" role="menuitem" tabindex="0">1x</div>
                        <div class="jellyjump-menu-item" data-value="1.25" role="menuitem" tabindex="0">1.25x</div>
                        <div class="jellyjump-menu-item" data-value="1.5" role="menuitem" tabindex="0">1.5x</div>
                        <div class="jellyjump-menu-item" data-value="1.75" role="menuitem" tabindex="0">1.75x</div>
                        <div class="jellyjump-menu-item" data-value="2" role="menuitem" tabindex="0">2x</div>
                    </div>
                </div>
                <button class="btn jellyjump-btn-small download-track-btn" title="Download Track">
                    <svg width="16" height="16" fill="currentColor">
                        <use href="assets/icons/sprite.svg#icon-download"></use>
                    </svg>
                </button>
                <button class="btn jellyjump-btn-small add-to-playlist-btn" title="Add to Playlist">
                    <svg width="16" height="16" fill="currentColor">
                        <use href="assets/icons/sprite.svg#icon-plus"></use>
                    </svg>
                </button>
            </div>
        </div>
        <div class="tool-card-grid" style="grid-template-columns: 1fr 1fr 1fr;">
            <div class="tool-card-input">
                <label>Codec</label>
                <span class="meta-codec text-sm">—</span>
            </div>
            <div class="tool-card-input">
                <label>Details</label>
                <span class="meta-details text-sm">—</span>
            </div>
            <div class="tool-card-input">
                <label>Language</label>
                <span class="meta-language text-sm">—</span>
            </div>
        </div>
        <!-- Save as: Download and Add to Playlist use the one picked. -->
        <div class="track-preset hidden mt-sm">
            <div class="track-preset-options" role="radiogroup" aria-label="Save as"></div>
            <div class="track-preset-hint text-xs text-muted mt-xs"></div>
        </div>
        <div class="progress-container hidden flex items-center gap-xs text-primary mt-xs">
            <div class="spinner-sm border-2 border-current border-t-transparent rounded-full w-4 h-4 animate-spin">
            </div>
            <span class="text-xs font-bold">Extracting...</span>
        </div>
    </div>
</template>
`);var S=class{static async init(r,a){let o=document.getElementById(`track-management-content-template`),s=document.getElementById(`track-management-footer-template`);if(!o||!s)return;let c=i({maxWidth:`700px`});c.setTitle(`Video & Audio Tracks`),c.setBody(o.content.cloneNode(!0)),c.setFooter(s.content.cloneNode(!0));let l=c.modal,u=l.querySelector(`.source-filename`);u.textContent=`Source: ${r.title}`;let d=c.querySelector(`.mb-modal-close-btn`);d&&c.isPanel?d.remove():d&&d.addEventListener(`click`,()=>c.close()),c.open();try{await a.ensureMetadata(r),l.querySelector(`.tracks-loading`).classList.add(`hidden`),l.querySelector(`.tracks-content`).classList.remove(`hidden`);let e={video:r.videoTracks||[],audio:r.audioTracks||[]};this.renderTracks(e,r,l,a,c)}catch(i){if(t.error(`Failed to load tracks:`,i),e.from(i).code===`FILE_MISSING`){c.close(),n.show(`"${r.title}" is no longer available (the browser's storage may have been cleared), so it was removed from the playlist.`,6e3,!0);let e=a.items.indexOf(r);e!==-1&&(a.removeItem(e),t.log(`[TrackManagerMenu] Removed unavailable item: ${r.title}`));return}l.querySelector(`.tracks-loading`).classList.add(`hidden`),l.querySelector(`.mb-modal-body`).insertAdjacentHTML(`beforeend`,String(x`<div class="p-md text-danger">Failed to load tracks: ${i.message}</div>`))}}static renderTracks(e,t,r,i,a){let o=r.querySelector(`.video-track-list`),s=r.querySelector(`.audio-track-list`),c=r.querySelector(`.video-tracks-section .track-count`),l=r.querySelector(`.audio-tracks-section .track-count`),u=r.querySelector(`.video-tracks-section .no-tracks-message`),d=r.querySelector(`.audio-tracks-section .no-tracks-message`);c.textContent=e.video.length,l.textContent=e.audio.length,e.video.length===0&&u.classList.remove(`hidden`),e.audio.length===0&&d.classList.remove(`hidden`);let f=document.getElementById(`track-card-template`),p=[],m=(r,o,s)=>{r.forEach((r,c)=>{let l=f.content.cloneNode(!0).querySelector(`.track-card`);l.querySelector(`.track-index`).textContent=c+1,l.querySelector(`.meta-codec`).textContent=r.codecString||r.codec||`Unknown`,l.querySelector(`.meta-language`).textContent=r.language||`und`;let u=``;u=s===`video`?`${r.width}x${r.height}`:`${r.channels}ch, ${r.sampleRate}Hz`,l.querySelector(`.meta-details`).textContent=u;let d=l.querySelector(`.download-track-btn`),m=l.querySelector(`.add-to-playlist-btn`),h=l.querySelector(`[data-speed-btn]`),g=l.querySelector(`[data-speed-menu]`),_=y.init({button:h,menu:g,initialValue:`1`});p.push(_);let v=s===`audio`?this.renderAudioPresets(l,r):null,b=s===`video`?this.renderVideoPresets(l,r,t,e.audio):null,x=async e=>{let r=parseFloat(_.getValue()),o=b?.();if(o&&o!==`raw`){if(r!==1){n.show(`Speed changes work with Raw. Pick Raw, or set the speed back to 1x.`,5e3,!0);return}await this.extractVideoWithPreset({item:t,trackIndex:c,presetId:o,addToPlaylist:e,modalInstance:a,playlist:i});return}let{format:l,bitrate:u}=v?v():{format:`mp4`,bitrate:null};if(e){let e=this.outputFilename({item:t,trackType:s,trackIndex:c,format:l,speed:r,bitrate:u});if(i.items.some(t=>t.title===e)){n.show(`"${e}" is already in the playlist.`,4e3,!0);return}}this.extractTrack({index:i.items.indexOf(t),trackIndex:c,trackType:s,format:l,bitrate:u,addToPlaylist:e,speed:r,modalInstance:a,playlist:i})};d.addEventListener(`click`,()=>x(!1)),m.addEventListener(`click`,()=>x(!0)),o.appendChild(l)})};m(e.video,o,`video`),m(e.audio,s,`audio`),a.onCleanup(()=>{p.forEach(e=>e.destroy())})}static renderPresetRow(e,t,n,r){let i=e.querySelector(`.track-preset`),a=e.querySelector(`.track-preset-options`),o=e.querySelector(`.track-preset-hint`),s=n,c=t.map(e=>{let t=document.createElement(`button`);return t.type=`button`,t.className=`track-preset-btn`,t.setAttribute(`role`,`radio`),t.dataset.preset=e.id,t.textContent=e.label,t.title=e.hint,t.addEventListener(`click`,()=>l(e.id)),a.appendChild(t),t}),l=e=>{s=t.some(t=>t.id===e)?e:n;for(let e of c){let t=e.dataset.preset===s;e.setAttribute(`aria-checked`,String(t)),e.tabIndex=t?0:-1}o.textContent=r(s)};return a.addEventListener(`keydown`,e=>{let n={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];if(!n)return;e.preventDefault();let r=t[(t.findIndex(e=>e.id===s)+n+t.length)%t.length];l(r.id),c.find(e=>e.dataset.preset===r.id)?.focus()}),l(s),i.classList.remove(`hidden`),()=>s}static renderAudioPresets(e,t){let n=this.renderPresetRow(e,p,f,e=>{let n=u(e),r=_(e,t);if(n.id===`raw`){let e=t.codecString||t.codec||`unknown`;return`${n.hint}: ${e}, ${t.channels}ch · .${r.format}`}let i=a(l(r.bitrate,t.duration));return[r.note||n.hint,`.m4a`,i].filter(Boolean).join(` · `)});return()=>_(n(),t)}static renderVideoPresets(e,t,n,r){let i=n.videoInfo||{},l=t.duration||n.duration,u=d(n.fileSize,l,r)||i.bitrate||0,f={codec:t.codec,codecString:t.codecString,width:t.width||i.width,height:t.height||i.height,fps:i.fps,bitrate:u,decodable:i.decodable},p=r[0]??null;return this.renderPresetRow(e,o,m,e=>{let t=c(e),n=s(e,f);if(n.mode===`raw`)return`${t.hint} · .mp4`;let i=n.mode===`encode`?`H.264 ${n.height}p ~${((n.bitrate??0)/1e6).toFixed(1)} Mbps + AAC`:n.note,o=a(g(n,u,l,p));return[i,p?`audio: track ${r.indexOf(p)+1}${p.language&&p.language!==`und`?` (${p.language})`:``}`:`no audio`,`.mp4`,o].filter(Boolean).join(` · `)})}static async extractVideoWithPreset({item:e,trackIndex:r,presetId:i,addToPlaylist:a,modalInstance:o,playlist:s}){let l=c(i),u=`${e.title.replace(/\.[^/.]+$/,``)} (${l.id[0].toUpperCase()}${l.id.slice(1)}).mp4`;if(a&&s.items.some(e=>e.title===u)){n.show(`"${u}" is already in the playlist.`,4e3,!0);return}let d=null;if(!a&&typeof window<`u`&&`showSaveFilePicker`in window)try{d=await window.showSaveFilePicker({suggestedName:u,types:[{description:`MP4 video`,accept:{"video/mp4":[`.mp4`]}}]})}catch(e){e?.name!==`AbortError`&&t.error(`Save picker failed:`,e);return}await b({name:`${l.label.replace(`★ `,``)} video`,subject:e.title,background:!0,keepOpen:!0,modal:o,work:async({signal:t,onProgress:n})=>{let a=await v.getSourceBlob(e,()=>s.save()),o=d?await d.createWritable():null;return h.extractVideoPreset({source:a,trackIndex:r,presetId:i,writable:o,onProgress:n,signal:t})},done:({blob:t,plan:r})=>{let i=r.mode===`copy`?`video kept as is, audio made small`:`H.264 ${r.height}p`;t?a?(s.insertProcessedItem(e,t,u,{mediaType:`video`}),n.show(`Added "${u}" (${i}).`,4e3)):this.downloadBlob(t,u):n.show(`Saved "${d?.name??u}" (${i}).`,5e3)}})}static downloadBlob(e,t){let n=URL.createObjectURL(e),r=document.createElement(`a`);r.href=n,r.download=t,document.body.appendChild(r),r.click(),document.body.removeChild(r),setTimeout(()=>URL.revokeObjectURL(n),6e4)}static outputFilename({item:e,trackType:t,trackIndex:n,format:r,speed:i,bitrate:a=null}){let o=a?`-${Math.round(a/1e3)}k`:``,s=i===1?``:`-${i}x`;return`${e.title.replace(/\.[^/.]+$/,``)}-${t}-track${n+1}${o}${s}.${r}`}static async extractTrack({index:e,trackIndex:t,trackType:n,format:r,bitrate:i=null,addToPlaylist:a,speed:o,modalInstance:s,playlist:c}){let l=c.items[e],u=s.modal;await b({name:i?`Encode audio track ${t+1} (${Math.round(i/1e3)} kbps)`:`Extract ${n} track ${t+1}`,subject:l.title,background:!0,keepOpen:!0,modal:s,work:async({signal:e,onProgress:a})=>{let s=await v.getSourceBlob(l,()=>c.save());return h.extractTrack({source:s,trackIndex:t,trackType:n,format:r,speed:o,bitrate:i,onProgress:a,signal:e})},done:e=>this.handleExtractionSuccess({blob:e,originalItem:l,trackType:n,trackIndex:t,format:r,bitrate:i,addToPlaylist:a,speed:o,playlist:c,modal:u})})}static handleExtractionSuccess({blob:e,originalItem:t,trackType:n,trackIndex:r,format:i,bitrate:a=null,addToPlaylist:o,speed:s,playlist:c,modal:l}){let u=this.outputFilename({item:t,trackType:n,trackIndex:r,format:i,speed:s,bitrate:a}),d=l.querySelector(`.progress-section`),f=l.querySelector(`.success-message`);if(o){let r=(t.path||t.title).includes(`/`)?t.path.split(`/`).slice(0,-1).join(`/`)+`/`+u:t.title+`/`+u,i=c.items.indexOf(t);c.insertProcessedItem(t,e,u,{mediaType:n===`video`?`video`:`audio`,extra:{path:r,isAudioOnly:n===`audio`}}),f.classList.remove(`hidden`),d.classList.add(`hidden`),setTimeout(()=>{let e=c.container.querySelector(`[data-index="${i+1}"]`);e&&e.scrollIntoView({behavior:`smooth`,block:`nearest`})},100)}else{let t=URL.createObjectURL(e),n=document.createElement(`a`);n.href=t,n.download=u,document.body.appendChild(n),n.click(),document.body.removeChild(n),d.classList.add(`hidden`)}}};export{S as TrackManagerMenu};
//# sourceMappingURL=TrackManagerMenu-Dce69GsS.js.map