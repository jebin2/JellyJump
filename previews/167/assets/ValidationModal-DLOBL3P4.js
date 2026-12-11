import{r as e}from"./JobQueue-Bj_xKkof.js";var t=class{static async show({items:t,processor:n,onComplete:r,onToast:i}){if(t.length===0){i?.(`No channels found to check`);return}let a=new AbortController,o=new e({maxWidth:`400px`,onClose:()=>{a.abort(),r?.()}});o.setTitle(`Check Channels`);let s=document.createElement(`div`);s.className=`validation-modal-content`,s.innerHTML=`
            <div class="validation-progress-bar"><div class="validation-progress-fill"></div></div>
            <div class="validation-status" role="status">Starting…</div>
            <div class="validation-counts">
                <span class="count-working">Working: <b>0</b></span>
                <span class="count-broken">Not available: <b>0</b></span>
            </div>
            <div class="validation-current-item"></div>
        `,o.setBody(s);let c=document.createElement(`button`);c.className=`btn jellyjump-btn-small ml-auto`,c.textContent=`Stop`,c.addEventListener(`click`,()=>o.close()),o.setFooter(c),o.open();let l=s.querySelector(`.validation-progress-fill`),u=s.querySelector(`.validation-status`),d=s.querySelector(`.validation-current-item`),f=s.querySelector(`.count-working b`),p=s.querySelector(`.count-broken b`),m=t.length.toLocaleString(),h=0;await n.validateStreams(t,(e,n,r)=>{r?p.textContent=(e-h).toLocaleString():f.textContent=(++h).toLocaleString(),l.style.width=`${e/t.length*100}%`,u.textContent=`${e.toLocaleString()} of ${m} checked`,d.textContent=n.title},a.signal),a.signal.aborted||(u.textContent=`Done: ${h.toLocaleString()} of ${m} can be played. The others are crossed out in the playlist.`,d.textContent=``,c.textContent=`Close`)}};export{t as ValidationModal};
//# sourceMappingURL=ValidationModal-DLOBL3P4.js.map