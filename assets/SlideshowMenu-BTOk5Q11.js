import{m as e}from"./ErrorReporter-CpXf3MZm.js";import{C as t,t as n,x as r}from"./MediaProcessor-BhIkQCjW.js";import{t as i}from"./CustomDropdown-CVU7lC-h.js";import{a,c as o,o as s}from"./Playlist-DkUdh9YC.js";import{t as c}from"./MenuJob-QsntaRje.js";import{t as l}from"./MoveButtons-OlolziKG.js";a(`<!-- slideshow: loaded with its tool (ui/menus/core/Templates.js) -->
<!-- Slideshow Content Template -->
<template id="slideshow-content-template">
    <div class="slideshow-container">

        <!-- Dropzone -->
        <div class="slideshow-dropzone" role="button" tabindex="0" aria-label="Upload images">
            <svg width="32" height="32" fill="currentColor" style="opacity:0.5; margin-bottom:8px;">
                <use href="assets/icons/sprite.svg#icon-image"></use>
            </svg>
            <p class="text-sm text-secondary">Drag &amp; drop images here or <span class="slideshow-browse-link"
                    style="color:var(--accent-primary);cursor:pointer;text-decoration:underline;">browse</span></p>
            <p class="text-xs text-muted mt-xs">PNG, JPG, GIF, WebP, BMP — add multiple at once</p>
            <input type="file" class="slideshow-file-input" accept="image/*" multiple style="display:none;">
        </div>

        <!-- Image List -->
        <div class="slideshow-image-list hidden">
            <div class="slideshow-list-header flex-between mb-xs">
                <span class="text-xs text-secondary font-mono">IMAGES <span
                        class="slideshow-count text-accent font-bold">0</span></span>
                <button class="slideshow-add-more-btn jellyjump-btn-small" title="Add more images">
                    <svg width="14" height="14" fill="currentColor">
                        <use href="assets/icons/sprite.svg#icon-plus"></use>
                    </svg>
                    <span>Add More</span>
                </button>
            </div>
            <!-- Table header -->
            <div class="slideshow-table-header slideshow-row-grid text-xs text-muted font-mono px-xs py-xs">
                <span></span><!-- drag -->
                <span></span><!-- thumb -->
                <span>FILE</span>
                <span class="text-center">DURATION</span>
                <span></span><!-- remove -->
            </div>
            <div class="slideshow-items-list"></div>
        </div>

        <!-- Settings -->
        <div class="slideshow-settings mt-md">
            <label class="text-xs text-secondary font-mono mb-sm block">TRANSITION</label>

            <div class="slideshow-transition-row flex gap-md items-start mb-sm flex-wrap">
                <!-- Transition type -->
                <div class="setting-group" style="flex:2; min-width:130px;">
                    <label class="text-xs font-bold mb-xs block">Type</label>
                    <div class="jellyjump-menu-btn-container">
                        <div class="mb-select jellyjump-menu-btn w-full slideshow-transition-btn"
                            id="slideshow-transition-btn" aria-haspopup="true" aria-expanded="false">
                            <span>Cut</span>
                        </div>
                        <div class="jellyjump-menu w-full" id="slideshow-transition-menu" role="menu">
                            <div class="jellyjump-menu-item active" data-value="cut" role="menuitem">
                                <span class="menu-label text-sm font-bold">Cut</span>
                                <span class="text-xs text-secondary ml-auto">Instant</span>
                            </div>
                            <div class="jellyjump-menu-item" data-value="crossfade" role="menuitem">
                                <span class="menu-label text-sm">Crossfade</span>
                                <span class="text-xs text-secondary ml-auto">Blend</span>
                            </div>
                            <div class="jellyjump-menu-item" data-value="slide-left" role="menuitem">
                                <span class="menu-label text-sm">Slide Left</span>
                            </div>
                            <div class="jellyjump-menu-item" data-value="slide-right" role="menuitem">
                                <span class="menu-label text-sm">Slide Right</span>
                            </div>
                            <div class="jellyjump-menu-item" data-value="slide-up" role="menuitem">
                                <span class="menu-label text-sm">Slide Up</span>
                            </div>
                            <div class="jellyjump-menu-item" data-value="slide-down" role="menuitem">
                                <span class="menu-label text-sm">Slide Down</span>
                            </div>
                            <div class="jellyjump-menu-item" data-value="fade-to-black" role="menuitem">
                                <span class="menu-label text-sm">Fade to Black</span>
                                <span class="text-xs text-secondary ml-auto">Cinematic</span>
                            </div>
                            <div class="jellyjump-menu-item" data-value="wipe-left" role="menuitem">
                                <span class="menu-label text-sm">Wipe Left</span>
                            </div>
                            <div class="jellyjump-menu-item" data-value="wipe-right" role="menuitem">
                                <span class="menu-label text-sm">Wipe Right</span>
                            </div>
                            <div class="jellyjump-menu-item" data-value="zoom-out" role="menuitem">
                                <span class="menu-label text-sm">Zoom Out</span>
                            </div>
                            <div class="jellyjump-menu-item" data-value="flip" role="menuitem">
                                <span class="menu-label text-sm">Flip</span>
                            </div>
                            <div class="jellyjump-menu-item" data-value="zoom" role="menuitem">
                                <span class="menu-label text-sm">Zoom</span>
                                <span class="text-xs text-secondary ml-auto">Ken Burns</span>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Transition duration -->
                <div class="slideshow-transition-duration-wrap setting-group"
                    style="flex:3; min-width:150px; display:none;">
                    <div class="flex-between mb-xs">
                        <label class="text-xs font-bold">Duration</label>
                        <span class="slideshow-trans-dur-val text-xs font-bold text-accent">0.5s</span>
                    </div>
                    <input type="range" aria-label="Transition length" class="quality-slider slideshow-trans-dur-slider w-full" min="0.3" max="2.0"
                        step="0.1" value="0.5">
                    <div class="flex-between mt-xs text-xs text-secondary">
                        <span>0.3s</span>
                        <span>1.0s</span>
                        <span>2.0s</span>
                    </div>
                </div>

                <!-- Output FPS -->
                <div class="setting-group" style="flex:2; min-width:120px;">
                    <label class="text-xs font-bold mb-xs block">Output FPS</label>
                    <div class="jellyjump-menu-btn-container">
                        <div class="mb-select jellyjump-menu-btn w-full slideshow-fps-btn" id="slideshow-fps-btn"
                            aria-haspopup="true" aria-expanded="false">
                            <span>30 fps</span>
                        </div>
                        <div class="jellyjump-menu w-full" id="slideshow-fps-menu" role="menu">
                            <div class="jellyjump-menu-item" data-value="24" role="menuitem">
                                <span class="menu-label text-sm">24 fps</span>
                                <span class="text-xs text-secondary ml-auto">Cinematic</span>
                            </div>
                            <div class="jellyjump-menu-item active" data-value="30" role="menuitem">
                                <span class="menu-label text-sm font-bold">30 fps</span>
                                <span class="text-xs text-secondary ml-auto">Standard</span>
                            </div>
                            <div class="jellyjump-menu-item" data-value="60" role="menuitem">
                                <span class="menu-label text-sm">60 fps</span>
                                <span class="text-xs text-secondary ml-auto">Smooth</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Music -->
            <label class="text-xs text-secondary font-mono mb-sm block mt-md">BACKGROUND MUSIC <span
                    class="text-muted font-normal">(optional)</span></label>
            <div class="slideshow-music-row flex gap-sm items-center flex-wrap">
                <label class="jellyjump-btn-small cursor-pointer flex-shrink-0 flex items-center gap-xs">
                    <svg width="14" height="14" fill="currentColor">
                        <use href="assets/icons/sprite.svg#icon-audio"></use>
                    </svg>
                    <span>Choose File</span>
                    <input type="file" class="slideshow-music-input" accept="audio/*" style="display:none;">
                </label>
                <span class="slideshow-music-name text-sm text-muted flex-1 truncate" style="min-width:0;">No file
                    selected</span>
                <button class="slideshow-music-clear jellyjump-btn-small hidden" title="Remove music">
                    <svg width="14" height="14" fill="currentColor">
                        <use href="assets/icons/sprite.svg#icon-close"></use>
                    </svg>
                </button>
            </div>
            <!-- Audio trim (shown after file selected) -->
            <div class="slideshow-audio-trim hidden mt-sm">
                <div class="flex-between mb-xs">
                    <label class="text-xs text-secondary font-mono">TRIM</label>
                    <div class="flex items-center gap-sm">
                        <span class="slideshow-trim-times text-xs font-bold text-accent"></span>
                        <button class="slideshow-audio-play jellyjump-btn-small" title="Preview selection">
                            <svg width="14" height="14" fill="currentColor">
                                <use class="slideshow-play-icon" href="assets/icons/sprite.svg#icon-play"></use>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="slideshow-dual-range">
                    <div class="slideshow-range-track">
                        <div class="slideshow-range-fill"></div>
                    </div>
                    <input type="range" aria-label="Audio start" class="slideshow-audio-start" min="0" step="0.01" value="0">
                    <input type="range" aria-label="Audio end" class="slideshow-audio-end" min="0" step="0.01" value="0">
                </div>
                <div class="flex-between text-xs text-secondary mt-xs">
                    <span class="slideshow-audio-start-label">0:00</span>
                    <span class="slideshow-audio-end-label">0:00</span>
                </div>
            </div>
        </div>
    </div>
</template>

<!-- Slideshow Image Item Template -->
<template id="slideshow-image-item-template">
    <div class="slideshow-item slideshow-row-grid items-center px-xs py-xs rounded border border-transparent"
        draggable="true">
        <!-- Drag handle -->
        <div class="slideshow-item-drag"></div>
        <!-- Thumbnail -->
        <div style="width:52px;height:48px;background:#000;border-radius:3px;overflow:hidden;">
            <img style="width:100%;height:100%;object-fit:cover;" alt="">
        </div>
        <!-- Filename -->
        <div class="slideshow-item-name text-sm truncate" style="min-width:0;"></div>
        <!-- Duration -->
        <div class="flex items-center justify-center gap-xs">
            <input type="text" class="slideshow-item-duration font-mono" value="3" placeholder="3">
            <span class="text-xs text-secondary flex-shrink-0">s</span>
        </div>
        <!-- Remove -->
        <button class="slideshow-item-remove text-muted" title="Remove" aria-label="Remove"
            style="background:none;border:none;cursor:pointer;padding:2px;display:flex;align-items:center;justify-content:center;border-radius:3px;width:100%;">
            <svg width="14" height="14" fill="currentColor">
                <use href="assets/icons/sprite.svg#icon-close"></use>
            </svg>
        </button>
    </div>
</template>
`);var u=/\.(png|jpe?g|gif|webp|bmp|avif|svg|jfif)$/i,d=e=>e.type.startsWith(`image/`)||!e.type&&u.test(e.name),f=class{static async init(a){let u=document.getElementById(`slideshow-image-item-template`),{modal:f,content:p}=s(`Images to Video`,`slideshow-content-template`,o.slideshow,{maxWidth:`760px`});if(!f)return;if(!u){e.error(`SlideshowMenu: templates not found`),f.close();return}let m=p.querySelector(`.slideshow-dropzone`),h=p.querySelector(`.slideshow-file-input`),ee=p.querySelector(`.slideshow-browse-link`),g=p.querySelector(`.slideshow-image-list`),_=p.querySelector(`.slideshow-items-list`),te=p.querySelector(`.slideshow-count`),v=p.querySelector(`.slideshow-add-more-btn`),y=p.querySelector(`#slideshow-transition-btn`),ne=p.querySelector(`#slideshow-transition-menu`),b=p.querySelector(`.slideshow-transition-duration-wrap`),x=p.querySelector(`.slideshow-trans-dur-slider`),S=p.querySelector(`.slideshow-trans-dur-val`),C=p.querySelector(`#slideshow-fps-btn`),w=p.querySelector(`#slideshow-fps-menu`),T=p.querySelector(`.slideshow-music-input`),E=p.querySelector(`.slideshow-music-name`),D=p.querySelector(`.slideshow-music-clear`),O=p.querySelector(`.slideshow-audio-trim`),k=p.querySelector(`.slideshow-audio-start`),A=p.querySelector(`.slideshow-audio-end`),j=p.querySelector(`.slideshow-range-fill`),M=p.querySelector(`.slideshow-trim-times`),re=p.querySelector(`.slideshow-audio-start-label`),N=p.querySelector(`.slideshow-audio-end-label`),P=p.querySelector(`.slideshow-audio-play`),F=p.querySelector(`.slideshow-play-icon`),I=p.querySelector(`.slideshow-btn`),L=p.querySelector(`.error-message`),R=[],z=null,B=0,V=null,H=null,U=null,W=[],G=i.init({button:y,menu:ne,initialValue:`cut`,onChange:e=>{e===`cut`?b.style.display=`none`:b.style.display=``}}),K=i.init({button:C,menu:w,initialValue:`30`});x.addEventListener(`input`,()=>{S.textContent=`${parseFloat(x.value).toFixed(1)}s`});let q=()=>{te.textContent=R.length,g.classList.toggle(`hidden`,R.length===0)},J=(e,t)=>{R.splice(t,0,...R.splice(e,1)),Y()},Y=()=>{_.innerHTML=``,R.forEach((e,t)=>{let n=u.content.cloneNode(!0),r=n.querySelector(`.slideshow-item`);r.querySelector(`img`).src=e.objectUrl,r.querySelector(`.slideshow-item-name`).textContent=e.name,r.dataset.index=t,r.addEventListener(`dragstart`,()=>{U=t,r.style.opacity=`0.5`}),r.addEventListener(`dragend`,()=>{r.style.opacity=``}),r.addEventListener(`dragover`,e=>{e.preventDefault(),r.style.outline=`2px solid var(--accent-primary)`}),r.addEventListener(`dragleave`,()=>{r.style.outline=``}),r.addEventListener(`drop`,e=>{if(e.preventDefault(),r.style.outline=``,U!==null&&U!==t){let e=U;U=null,J(e,t)}}),r.querySelector(`.slideshow-item-drag`).replaceChildren(l({list:_,index:t,count:R.length,name:e.name,move:J}));let i=r.querySelector(`.slideshow-item-duration`);i.value=String(e.duration),i.setAttribute(`aria-label`,`Seconds to show ${e.name}`),i.addEventListener(`input`,()=>{let t=parseFloat(i.value);!isNaN(t)&&t>0&&(e.duration=Math.max(.5,Math.min(60,t)))}),i.addEventListener(`change`,()=>{let t=parseFloat(i.value);e.duration=isNaN(t)?3:Math.max(.5,Math.min(60,t)),i.value=String(e.duration)}),r.querySelector(`.slideshow-item-remove`).addEventListener(`click`,()=>{URL.revokeObjectURL(R[t].objectUrl),R.splice(t,1),Y(),q()}),_.appendChild(n)}),q()},X=e=>{for(let t of e){if(!d(t))continue;let e=URL.createObjectURL(t);W.push(e),R.push({file:t,objectUrl:e,name:t.name,duration:3})}L?.classList.add(`hidden`),Y()};m.addEventListener(`click`,()=>h.click()),m.addEventListener(`keydown`,e=>{(e.key===`Enter`||e.key===` `)&&(e.preventDefault(),h.click())}),ee.addEventListener(`click`,e=>{e.stopPropagation(),h.click()}),h.addEventListener(`change`,()=>{h.files.length&&X(h.files),h.value=``}),m.addEventListener(`dragover`,e=>{e.preventDefault(),m.style.borderColor=`var(--accent-primary)`}),m.addEventListener(`dragleave`,()=>{m.style.borderColor=``}),m.addEventListener(`drop`,e=>{e.preventDefault(),m.style.borderColor=``;let t=Array.from(e.dataTransfer.files).filter(d);t.length&&X(t)}),v.addEventListener(`click`,()=>h.click());let Z=e=>`${Math.floor(e/60)}:${String(Math.floor(e%60)).padStart(2,`0`)}`,Q=()=>{let e=parseFloat(k.value),t=parseFloat(A.value),n=B||1;j.style.left=`${e/n*100}%`,j.style.width=`${(t-e)/n*100}%`,re.textContent=Z(e),N.textContent=Z(t),M.textContent=`${Z(e)} – ${Z(t)}`},$=()=>{if(V){try{V.stop()}catch{}V=null}F.setAttribute(`href`,`assets/icons/sprite.svg#icon-play`)};k.addEventListener(`input`,()=>{let e=parseFloat(k.value);e>=parseFloat(A.value)&&(A.value=Math.min(e+.1,B)),Q(),$()}),A.addEventListener(`input`,()=>{let e=parseFloat(k.value),t=parseFloat(A.value);t<=e&&(k.value=Math.max(t-.1,0)),Q(),$()}),P.addEventListener(`click`,async()=>{if(V)$();else if(z)try{H=H||new AudioContext,H.state===`suspended`&&await H.resume();let e=parseFloat(k.value),t=parseFloat(A.value),n=await r(z,e,t);if(!n)return;V=H.createBufferSource(),V.buffer=n,V.connect(H.destination),V.start(0),F.setAttribute(`href`,`assets/icons/sprite.svg#icon-pause`),V.onended=()=>{V=null,F.setAttribute(`href`,`assets/icons/sprite.svg#icon-play`)}}catch(t){e.warn(`[SlideshowMenu] Audio preview failed:`,t)}}),T.addEventListener(`change`,async()=>{if(T.files.length){z=T.files[0],E.textContent=z.name,D.classList.remove(`hidden`),$();try{B=await t(z);let e=B.toFixed(2);k.max=e,A.max=e,k.value=0,A.value=e,Q(),O.classList.remove(`hidden`)}catch(t){e.warn(`[SlideshowMenu] Could not decode audio for trim:`,t),O.classList.add(`hidden`)}}}),D.addEventListener(`click`,()=>{z=null,B=0,T.value=``,E.textContent=`No file selected`,D.classList.add(`hidden`),O.classList.add(`hidden`),$()}),I&&I.addEventListener(`click`,async()=>{if(R.length===0){L&&(L.textContent=`Please add at least one image.`,L.classList.remove(`hidden`));return}let e=R.map(e=>e.file),t=R.map(e=>e.duration),r=G.getValue(),i=parseFloat(x.value)||.5,o=parseInt(K.getValue(),10)||30,s=z||null,l=s&&B>0?parseFloat(k.value):0,u=s&&B>0?parseFloat(A.value):null;$(),await c({name:`Slideshow`,subject:e.length===1?`1 image`:`${e.length} images`,background:!0,modal:f,work:({signal:a,onProgress:c})=>n.createSlideshowVideo({imageBlobs:e,imageDurations:t,transition:r,transitionDuration:i,audioBlob:s,audioLoop:!0,audioStartTime:l,audioEndTime:u,fps:o,onProgress:e=>c(e,e<.9?`Rendering frames...`:`Finalizing...`),signal:a}),done:async e=>{let t=`slideshow-${r}-${Date.now()}.mp4`,{item:n}=a.insertProcessedItem(null,e,t,{mediaType:`video/mp4`,extra:{path:`Slideshow/${t}`}});await a.ensureMetadata(n)}})}),f.onCleanup(()=>{G.destroy(),K.destroy(),$(),H&&(H.close().catch(()=>{}),H=null);for(let e of W)try{URL.revokeObjectURL(e)}catch{}})}};export{f as SlideshowMenu};
//# sourceMappingURL=SlideshowMenu-BTOk5Q11.js.map