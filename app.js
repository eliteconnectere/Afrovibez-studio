/* Production cache-bust companion: keep this script aligned with the updated HTML entrypoint. */
/* Studio startup: bind the complete interface before loading optional backend dependencies. */
const SUPABASE_URL = "https://mjidrcyjpldhsywpqzxt.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1qaWRyY3lqcGxkaHN5d3Bxenh0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUyMTQxNzcsImV4cCI6MjExMDc5MDE3N30.Ul0kk7D0SiIbQqrWrNPi0ODUuDhzprWZypMYz1IvJkU";
let supabase = null;
let currentUser = null;
let currentArtist = null;
let releases = [];
let groupedReleases = [];
let analyticsByTrack = {};
let editingReleaseId = null;
const statusNames={live:"Live",review:"Under review",draft:"Draft",rejected:"Needs changes",deleted:"Deleted by me",revoked:"Withdrawn by AfroVibez"};
const $=s=>document.querySelector(s);
const $$=s=>document.querySelectorAll(s);
function toast(message,options={}){const el=$("#toast");el.textContent=(options.celebration?"🎉 ":"")+message;el.classList.toggle("celebration",!!options.celebration);el.classList.add("show");clearTimeout(window.toastTimer);window.toastTimer=setTimeout(()=>{el.classList.remove("show","celebration")},options.duration||3500)}
async function renderArtistIdentity(){
 const name=currentArtist?.stage_name||currentUser?.email?.split("@")[0]||"Artist";
 const initials=name.trim().split(/\s+/).slice(0,2).map(part=>part[0]||"").join("").toUpperCase()||"AV";
 let url="";
 if(currentArtist?.avatar_path&&supabase){
  const {data,error}=await supabase.storage.from("studio-artwork").createSignedUrl(currentArtist.avatar_path,3600);
  if(!error&&data?.signedUrl)url=data.signedUrl;
 }
 for(const selector of ["#studio-sidebar-avatar","#studio-top-avatar"]){
  const el=$(selector);if(!el)continue;
  el.innerHTML=url?'<img class="studio-avatar-photo" src="'+escapeHtml(url)+'" alt="'+escapeHtml(name)+' profile photo">':escapeHtml(initials);
  el.setAttribute("aria-label",name+" profile");
 }
 const preview=$("#profile-photo-preview"); if(preview) preview.innerHTML = url ? "<img class=\"studio-profile-preview-photo\" src=\"" + escapeHtml(url) + "\" alt=\"Artist profile photo\">" : "▧";
 const mini=$("#profile-menu");if(mini){const copy=mini.querySelector("span:nth-child(2)");if(copy){copy.querySelector("b").textContent=name;copy.querySelector("small").textContent=currentArtist?"Artist profile":"Profile setup";}}
}


const ARTIST_DEVICE_MEMORY_KEY="afrovibez.studio.artist-memory.v1";
function readArtistDeviceMemory(){try{return JSON.parse(localStorage.getItem(ARTIST_DEVICE_MEMORY_KEY+"."+(currentUser?.id||"guest"))||"{}")}catch{return {}}}
function saveArtistDeviceMemory(){if(!currentUser)return;const memory={language:$("#language")?.value.trim()||"",genre:$("#genre")?.value||"",producers:$("#producers")?.value.trim()||"",songwriters:$("#songwriters")?.value.trim()||"",composers:$("#composers")?.value.trim()||"",label:$("#label-name")?.value.trim()||""};try{localStorage.setItem(ARTIST_DEVICE_MEMORY_KEY+"."+currentUser.id,JSON.stringify(memory))}catch{toast("This phone could not save your artist defaults. Check available device storage.")}}
function applyArtistDeviceMemory(){if(!currentUser||editingReleaseId)return;const m=readArtistDeviceMemory();["language","producers","songwriters","composers","label-name"].forEach(id=>{const el=$("#"+id),key=id==="label-name"?"label":id;if(el&&!el.value&&m[key])el.value=m[key]});if($("#genre")&&!$("#genre").value&&m.genre&&Array.from($("#genre").options).some(o=>o.value===m.genre))$("#genre").value=m.genre}
["language","genre","producers","songwriters","composers","label-name"].forEach(id=>{const el=$("#"+id);el?.addEventListener("change",saveArtistDeviceMemory);el?.addEventListener("input",saveArtistDeviceMemory)});
$("#clear-artist-device-memory")?.addEventListener("click",()=>{if(!currentUser)return;if(!window.confirm("Clear saved artist defaults from this phone? This will not affect your Supabase artist profile or existing releases."))return;localStorage.removeItem(ARTIST_DEVICE_MEMORY_KEY+"."+currentUser.id);toast("Saved artist defaults cleared from this phone.")});

function showPage(name){const page=document.getElementById("page-"+name);if(!page)return;if(name==="upload"&&!editingReleaseId)applyArtistDeviceMemory();$$(".page").forEach(p=>p.classList.remove("active-page"));page.classList.add("active-page");$$(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===name));$("#crumb-current").textContent=({overview:"Overview",releases:"My releases",upload:"Upload music","artist-profile":"Artist profile",analytics:"Analytics",boost:"Boost music"})[name];$("#sidebar").classList.remove("open");window.scrollTo({top:0,behavior:"smooth"});if(name==="overview")loadOverview();if(name==="releases")loadReleases();if(name==="analytics")loadAnalytics();if(name==="boost"){populateBoostTracks();loadBoostRequests();}}
$$("[data-page]").forEach(b=>b.addEventListener("click",()=>showPage(b.dataset.page)));
$("#mobile-menu").addEventListener("click",()=>$("#sidebar").classList.toggle("open"));
function localToday(){const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")}
function releaseStatusLabel(r){return r.status==="approved"&&r.release_date&&r.release_date>localToday()?"Scheduled":(statusNames[r.status==="approved"?"live":r.status==="pending"?"review":r.status]||r.status)}
function statusBadge(status,releaseDate){const label=releaseStatusLabel({status,release_date:releaseDate});return '<span class="status '+(status==="approved"?"live":status==="pending"?"review":status==="rejected"?"rejected":"draft")+'">'+label+'</span>'}
async function loadOverview(){
 const welcome=$("#dashboard-welcome"),subtitle=$("#dashboard-subtitle");
 if(!currentUser||!currentArtist){
  if(welcome)welcome.textContent="Welcome to your studio";
  if(subtitle)subtitle.textContent="Sign in and complete your artist profile to manage releases and track performance.";
  ["dashboard-release-count","dashboard-live-count","dashboard-pending-count","dashboard-stream-count"].forEach(id=>{const el=$("#"+id);if(el)el.textContent="—";});
  $("#dashboard-recent-releases").innerHTML='<tr><td colspan="3" class="dashboard-empty">Sign in to see your releases here.</td></tr>';
  $("#dashboard-setup-list").innerHTML='<p class="dashboard-empty">Create your artist profile to begin.</p>';
  return;
 }
 if(welcome)welcome.textContent="Welcome back, "+currentArtist.stage_name;
 if(subtitle)subtitle.textContent="Here is what is happening with your music and artist workspace.";
 const mine=groupedReleases.filter(r=>r.status!=="deleted");
 const live=mine.filter(r=>r.status==="approved"&&(!r.release_date||r.release_date<=localToday())).length;
 const pending=mine.filter(r=>r.status==="pending").length;
 $("#dashboard-release-count").textContent=mine.length.toLocaleString();
 $("#dashboard-live-count").textContent=live.toLocaleString();
 $("#dashboard-pending-count").textContent=pending.toLocaleString();
 $("#dashboard-release-note").textContent=mine.length===1?"1 release in your catalogue":mine.length+" releases in your catalogue";
 const recent=[...mine].sort((a,b)=>new Date(b.created_at||0)-new Date(a.created_at||0)).slice(0,5);
 $("#dashboard-recent-releases").innerHTML=recent.length?recent.map(r=>'<tr><td><div class="track-cell"><span class="cover">♫</span><span>'+escapeHtml(r.title||"Untitled draft")+'<small>'+((r.release_type||"Single")+" · "+((r.track_count||1)+" track"+((r.track_count||1)===1?"":"s")))+'</small></span></div></td><td>'+statusBadge(r.status,r.release_date)+'</td><td>'+ (r.created_at?new Date(r.created_at).toLocaleDateString():"—")+'</td></tr>').join(""):'<tr><td colspan="3" class="dashboard-empty">No releases yet. Upload your first song to get started.</td></tr>';
 const setup=[
  ["Artist name",!!currentArtist.stage_name],
  ["Artist type",!!currentArtist.artist_type],
  ["Location",!!(currentArtist.country&&currentArtist.city)],
  ["Artist biography",!!currentArtist.bio],
  ["Profile photo",!!currentArtist.avatar_path],
  ["Contact email",!!currentArtist.contact_email]
 ];
 const completed=setup.filter(x=>x[1]).length;
 $("#dashboard-setup-list").innerHTML='<div class="setup-progress"><span>'+completed+' of '+setup.length+' complete</span><b>'+Math.round(completed/setup.length*100)+'%</b></div><div class="setup-progress-track"><i style="width:'+(completed/setup.length*100)+'%"></i></div>'+setup.map(([label,done])=>'<div class="setup-item"><span class="'+(done?"is-done":"is-missing")+'">'+(done?"✓":"•")+'</span><span>'+label+'</span><small>'+(done?"Complete":"Add details")+'</small></div>').join("");
 try{
  const cutoff=new Date(Date.now()-7*24*60*60*1000).toISOString();
  const [allStreams,recentStreams]=await Promise.all([
   supabase.from("studio_track_streams").select("id,studio_tracks!inner(artist_id)",{count:"exact",head:true}).eq("studio_tracks.artist_id",currentArtist.id),
   supabase.from("studio_track_streams").select("id,studio_tracks!inner(artist_id)",{count:"exact",head:true}).eq("studio_tracks.artist_id",currentArtist.id).gte("streamed_at",cutoff)
  ]);
  if(allStreams.error)throw allStreams.error;
  $("#dashboard-stream-count").textContent=Number(allStreams.count||0).toLocaleString();
  $("#dashboard-stream-note").textContent=Number(recentStreams.count||0).toLocaleString()+" in the last 7 days";
  if(recentStreams.error)$("#dashboard-stream-note").textContent="Recent stream count unavailable";
 }catch(error){
  $("#dashboard-stream-count").textContent="—";
  $("#dashboard-stream-note").textContent="Playback analytics unavailable";
  console.warn("Overview stream totals unavailable",error);
 }
}
function renderAll(){
 const query=$("#release-search").value.toLowerCase(),filter=$("#status-filter").value;
 const rows=(groupedReleases.length?groupedReleases:releases.map(r=>({...r,track_count:1,tracks:[r]}))).filter(r=>{
  const status=r.status, scheduled=status==="approved"&&r.release_date&&r.release_date>localToday();
  const matches=filter==="all"||(filter==="live"&&status==="approved"&&!scheduled)||(filter==="scheduled"&&scheduled)||(filter==="review"&&status==="pending")||status===filter;
  const trackText=(r.tracks||[]).map(t=>t.title||"").join(" ");
  return matches&&((r.title||"")+" "+trackText+" "+(r.studio_artists?.stage_name||"")).toLowerCase().includes(query);
 });
 $("#all-releases-table").innerHTML=rows.length?rows.map(r=>{
  const tracks=(r.tracks||releases.filter(t=>t.release_id===r.id)).filter(t=>t.status!=="deleted");
  const plays=tracks.reduce((n,t)=>n+(analyticsByTrack[t.id]?.streams||0),0);
  const canEdit=r.release_type==="Single"&&tracks.length>=1&&["draft","rejected"].includes(r.status);
  return '<tr><td><div class="track-cell"><span class="cover">♫</span><span>'+escapeHtml(r.title||"Untitled release")+'<small>'+escapeHtml(r.release_type||"Single")+'</small></span></div></td><td>'+escapeHtml(r.release_type||"Single")+'</td><td>'+tracks.length+'</td><td>'+statusBadge(r.status,r.release_date)+'</td><td>'+ (r.created_at?new Date(r.created_at).toLocaleDateString():"—")+'</td><td>'+plays+'</td><td><button class="mini-button" data-detail-release="'+r.id+'">Details</button>'+(canEdit?'<button class="mini-button" data-edit="'+tracks[0].id+'">Edit</button>':"")+'</td></tr>';
 }).join(""):'<tr><td colspan="7" style="text-align:center;padding:30px">No releases yet. Create your first release to get started.</td></tr>';
}
function escapeHtml(s){return String(s||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
$("#release-search").addEventListener("input",renderAll);$("#status-filter").addEventListener("change",renderAll);
function editRelease(id){
 const r=releases.find(item=>item.id===id);if(!r||!["draft","rejected"].includes(r.status))return;
 editingReleaseId=r.id;$("#track-title").value=r.title||"";$("#genre").value=r.genre||"";
 if(r.release_type&&!Array.from($("#release-type").options).some(o=>o.value===r.release_type)){const option=document.createElement("option");option.value=r.release_type;option.textContent=r.release_type+" (not currently supported)";$("#release-type").append(option);}
 $("#release-type").value=r.release_type||"Single";$("#language").value=r.language||"";
 $("#featured-artists").value=r.featured_artists||"";$("#producers").value=r.producers||"";$("#songwriters").value=r.songwriters||"";$("#composers").value=r.composers||"";
 $("#label-name").value=r.label_name||"";$("#release-date").value=r.release_date||"";
 const explicit=(r.explicit_content||"").toLowerCase();$("#explicit").value=explicit.includes("explicit")?"Explicit":explicit.includes("instrumental")?"Instrumental":explicit?"Clean":"";
 $("#isrc").value=r.isrc||"";$("#upc").value=r.upc||"";$("#lyrics").value=r.lyrics||"";$("#description").value=r.description||"";$("#allow-downloads").checked=r.allow_downloads!==false;$("#allow-downloads").disabled=r.status!=="draft";
 $("#rights-check").checked=false;$("#metadata-check").checked=false;$("#audio-file").value="";$("#art-file").value="";
 $("#audio-title").textContent=r.audio_filename||(r.audio_path?"Previously uploaded audio will be kept":"No audio uploaded yet");
 $("#art-title").textContent=r.artwork_path?"Previously uploaded cover artwork will be kept":"Upload your own cover artwork · Required";
 $("#save-draft").textContent="Update draft";$("#submit-release").textContent="Update and submit for review →";
 const deleteDraftButton=$("#delete-current-draft");
 if(deleteDraftButton){deleteDraftButton.hidden=r.status!=="draft";deleteDraftButton.dataset.releaseId=r.release_id||"";}
 $("#save-draft").textContent="Update draft";$("#submit-release").textContent="Update and submit for review →";
 showValidation("release-validation",[]);showPage("upload");
}
$("#all-releases-table").addEventListener("click",e=>{
 const edit=e.target.closest("[data-edit]");if(edit){editRelease(edit.dataset.edit);return;}
 const grouped=e.target.closest("[data-detail-release]");
 if(grouped){
  const rel=groupedReleases.find(x=>x.id===grouped.dataset.detailRelease);if(!rel)return;
  const ordered=(rel.tracks||[]).slice().sort((a,b)=>(a.track_number||0)-(b.track_number||0));
  const lines=["Format: "+rel.release_type,"Status: "+releaseStatusLabel(rel),"Track count: "+ordered.length,"Genre: "+(rel.genre||"Not supplied"),"Language: "+(rel.language||"Not supplied"),"Release date: "+(rel.release_date||"Not supplied"),"Label: "+(rel.label_name||"Not supplied"),"UPC/EAN: "+(rel.upc||"Not supplied"),"Tracklist:",...ordered.map((t,i)=>(i+1)+". "+(t.title||"Untitled track")+" — "+(t.primary_artist_name||rel.studio_artists?.stage_name||"Artist")+(t.duration_seconds?" ("+Math.floor(t.duration_seconds/60)+":"+String(t.duration_seconds%60).padStart(2,"0")+")":""))];
  if(rel.review_note)lines.push("Management note: "+rel.review_note);
  openModal(rel.title||"Release details",lines.join("\\n"));if(rel.status==="draft")addDraftDeleteAction("release",rel.id);else if(rel.status==="approved"&&(!rel.release_date||rel.release_date<=localToday()))ordered.filter(t=>t.status==="approved"&&(!t.release_date||t.release_date<=localToday())).forEach(t=>addLiveRemoveAction(t.id,t.title));return;
 }
 const button=e.target.closest("[data-detail]");if(!button)return;
 const r=releases.find(item=>item.id===button.dataset.detail);if(!r)return;
 const lines=["Status: "+releaseStatusLabel(r),"Genre: "+(r.genre||"Not supplied"),"Release type: "+(r.release_type||"Not supplied"),"Language: "+(r.language||"Not supplied"),"Release date: "+(r.release_date||"Not supplied"),"Featured artists: "+(r.featured_artists||"Not supplied"),"Producers: "+(r.producers||"Not supplied"),"Songwriters: "+(r.songwriters||"Not supplied"),"Composers: "+(r.composers||"Not supplied"),"Record label: "+(r.label_name||"Not supplied"),"ISRC: "+(r.isrc||"Not supplied"),"UPC/EAN: "+(r.upc||"Not supplied"),"Added: "+new Date(r.created_at).toLocaleString()];
 if(r.review_note)lines.push("Review note: "+r.review_note);
 openModal(r.title||"Release details",lines.join("\\n"));if(r.status==="draft")addDraftDeleteAction("track",r.id);else if(r.status==="approved"&&(!r.release_date||r.release_date<=localToday()))addLiveRemoveAction(r.id);
});

$('#all-releases-table').addEventListener('click',async e=>{const del=e.target.closest('[data-delete]');if(!del)return;const row=releases.find(x=>x.id===del.dataset.delete);if(!row)return;const confirmed=window.confirm('PERMANENTLY DELETE THIS SONG?\\n\\nThis cannot be undone. The release and its uploaded audio/artwork will be removed from your artist account and AfroVibez. You will not be able to restore or download it from Studio. To release it again, you must upload it again as a new release.\\n\\nContinue?');if(!confirmed)return;del.disabled=true;const {data,error}=await supabase.rpc('artist_delete_studio_track',{p_track_id:row.id});if(error){del.disabled=false;toast(error.message);return;}if(!data){del.disabled=false;toast('This song could not be deleted.');return;}const cleanup=[];if(row.audio_path)cleanup.push(supabase.storage.from('studio-audio').remove([row.audio_path]));if(row.artwork_path)cleanup.push(supabase.storage.from('studio-artwork').remove([row.artwork_path]));const cleanupResults=await Promise.all(cleanup);const cleanupFailed=cleanupResults.some(result=>result.error);await loadReleases();toast(cleanupFailed?'Song deleted from your account. Some stored media cleanup needs support attention.':'Song permanently deleted. To release it again, upload it again as a new release.');});
async function loadReleases(){
 if(!currentArtist){releases=[];groupedReleases=[];renderAll();return}
 const [trackResult,releaseResult]=await Promise.all([
  supabase.from("studio_tracks").select("*,studio_artists(stage_name)").eq("artist_id",currentArtist.id).neq("status","deleted").order("created_at",{ascending:false}),
  supabase.from("studio_releases").select("*,studio_artists(stage_name),studio_tracks(id,title,primary_artist_name,track_number,duration_seconds,status,release_type,genre,audio_path,artwork_path,release_date,created_at)").eq("artist_id",currentArtist.id).neq("status","deleted").order("created_at",{ascending:false})
 ]);
 if(trackResult.error){toast(trackResult.error.message);return}
 releases=(trackResult.data||[]).filter(track=>track.status!=="deleted");
 if(releaseResult.error){console.warn("Grouped release list unavailable",releaseResult.error);groupedReleases=[];}
 else groupedReleases=(releaseResult.data||[]).map(r=>{
  const activeTracks=(r.studio_tracks||[]).filter(track=>track.status!=="deleted").sort((a,b)=>(a.track_number||0)-(b.track_number||0));
  return {...r,tracks:activeTracks,track_count:activeTracks.length};
 });
 renderAll();populateBoostTracks();await checkReviewNotifications();
}


function populateBoostTracks(){
 const select=$("#boost-track");if(!select)return;
 const previous=select.value;
 const live=releases.filter(r=>r.status==="approved"&&(!r.release_date||r.release_date<=localToday()));
 select.innerHTML='<option value="">Choose one of your live songs</option>'+live.map(r=>'<option value="'+escapeHtml(r.id)+'">'+escapeHtml(r.title||"Untitled release")+'</option>').join("");
 if(live.some(r=>r.id===previous))select.value=previous;
 if(!live.length)select.innerHTML='<option value="">No approved live songs available yet</option>';
}
function boostMoney(minor,currency){
 if(minor==null)return "Quote not set yet";
 try{return new Intl.NumberFormat(undefined,{style:"currency",currency:currency||"NGN"}).format(Number(minor)/100)}catch{return (currency||"NGN")+" "+(Number(minor)/100).toFixed(2)}
}
async function loadBoostRequests(){
 const host=$("#boost-request-list");if(!host)return;
 if(!currentUser||!currentArtist){host.innerHTML='<p class="dashboard-empty">Sign in and complete your artist profile to view boost requests.</p>';return;}
 host.innerHTML='<p class="dashboard-empty">Loading your requests…</p>';
 const {data,error}=await supabase.from("studio_promotion_requests").select("id,track_id,request_note,status,admin_price_minor,currency,admin_note,requested_at,updated_at").eq("artist_id",currentArtist.id).order("requested_at",{ascending:false}).limit(100);
 if(error){host.innerHTML='<p class="dashboard-empty">Your boost requests could not be loaded: '+escapeHtml(error.message)+'</p>';return;}
 if(!data?.length){host.innerHTML='<p class="dashboard-empty">You have not requested a boost yet. Your submitted requests will appear here.</p>';return;}
 const statusLabel={requested:"Awaiting Management review",priced:"Quote ready",approved:"Approved by Management",declined:"Declined",completed:"Completed",cancelled:"Cancelled"};
 host.innerHTML=data.map(item=>{
  const track=releases.find(r=>r.id===item.track_id);
  const detail=String(item.request_note||"").split("\n").map(escapeHtml).join("<br>");
  return '<article class="panel" style="padding:16px;margin:12px 0"><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><strong>'+escapeHtml(track?.title||"Your song")+'</strong><span class="status '+(item.status==="completed"||item.status==="approved"?"live":item.status==="declined"?"rejected":"review")+'">'+escapeHtml(statusLabel[item.status]||item.status)+'</span></div><p style="margin:10px 0 6px"><b>Management quote:</b> '+escapeHtml(boostMoney(item.admin_price_minor,item.currency))+'</p><div class="field-help">'+detail+'</div>'+(item.admin_note?'<p class="field-help" style="margin-top:10px"><b>Management note:</b> '+escapeHtml(item.admin_note)+'</p>':"")+'<small class="field-help">Requested '+(item.requested_at?new Date(item.requested_at).toLocaleString():"—")+'</small></article>';
 }).join("");
}
$("#boost-request-form")?.addEventListener("submit",async event=>{
 event.preventDefault();
 if(!currentUser||!currentArtist){showAuthDialog();toast("Sign in and complete your artist profile first.");return;}
 const trackId=$("#boost-track").value,track=releases.find(r=>r.id===trackId);
 if(!track||track.status!=="approved"){toast("Choose one of your approved live songs.");return;}
 const country=$("#boost-country").value.trim(),genre=$("#boost-genre").value.trim(),duration=Number($("#boost-duration").value),goals=$("#boost-goals").value.trim();
 if(!country||![7,14,30,90,180].includes(duration)){toast("Complete the required campaign details.");return;}
 const requestNote=["Campaign type: Song Boost","Target country: "+country,"Audience genre: "+(genre||track.genre||"Open to recommendation"),"Requested duration: "+({7:"7 days",14:"14 days",30:"30 days",90:"3 months",180:"6 months"}[duration]||duration+" days"),"Campaign goals: "+(goals||"Not specified")].join("\n");
 const button=$("#submit-boost-request"),label=button.textContent;button.disabled=true;button.textContent="Submitting request…";
 const {error}=await supabase.from("studio_promotion_requests").insert({artist_id:currentArtist.id,track_id:track.id,request_note:requestNote,currency:"NGN"});
 button.disabled=false;button.textContent=label;
 if(error){toast("Your boost request could not be submitted: "+error.message);return;}
 $("#boost-request-form").reset();populateBoostTracks();toast("Boost quote request sent to AfroVibez Management.");await loadBoostRequests();
});
async function loadAnalytics(){
 const host=$("#analytics-content");if(!host)return;
 if(!currentUser||!currentArtist){host.innerHTML='<div class="panel analytics-empty"><h2>Sign in to view your song stats</h2><p>Song analytics are private to the artist account that owns each release.</p></div>';return;}
 if(!releases.length)await loadReleases();
 host.innerHTML='<div class="panel analytics-empty"><h2>Loading playback activity…</h2><p>Only qualifying playback events are counted.</p></div>';
 const {data,error}=await supabase.from("studio_track_streams").select("track_id,listener_key,listened_seconds,streamed_at,studio_tracks!inner(title,artist_id)").eq("studio_tracks.artist_id",currentArtist.id).order("streamed_at",{ascending:false}).limit(10000);
 if(error){host.innerHTML='<div class="panel analytics-empty"><h2>Analytics could not load</h2><p>'+escapeHtml(error.message)+'</p></div>';return;}
 const rows=data||[],cutoff=Date.now()-7*24*60*60*1000,stats={};
 for(const r of releases){stats[r.id]={title:r.title||"Untitled release",streams:0,devices:new Set(),seconds:0,last:null,last7:0};}
 for(const e of rows){const s=stats[e.track_id];if(!s)continue;s.streams++;s.devices.add(e.listener_key);s.seconds+=Number(e.listened_seconds)||0;if(!s.last||e.streamed_at>s.last)s.last=e.streamed_at;if(new Date(e.streamed_at).getTime()>=cutoff)s.last7++;}
 analyticsByTrack={};Object.entries(stats).forEach(([id,s])=>analyticsByTrack[id]={streams:s.streams,devices:s.devices.size,seconds:s.seconds});
 const total=Object.values(stats).reduce((n,s)=>n+s.streams,0),unique=new Set(rows.map(e=>e.listener_key)).size,totalSeconds=rows.reduce((n,e)=>n+(Number(e.listened_seconds)||0),0),last7=rows.filter(e=>new Date(e.streamed_at).getTime()>=cutoff).length;
 const cards='<div class="stat-grid"><article class="stat-card"><div class="stat-top">Total streams</div><div class="stat-value">'+total.toLocaleString()+'</div><div class="stat-foot">30-second qualifying plays</div></article><article class="stat-card"><div class="stat-top">Unique listener devices</div><div class="stat-value">'+unique.toLocaleString()+'</div><div class="stat-foot">Device-level estimate, not verified people</div></article><article class="stat-card"><div class="stat-top">Last 7 days</div><div class="stat-value">'+last7.toLocaleString()+'</div><div class="stat-foot">Qualifying streams</div></article><article class="stat-card"><div class="stat-top">Listening time</div><div class="stat-value">'+(totalSeconds/3600).toFixed(1)+'h</div><div class="stat-foot">From qualifying playback sessions</div></article></div>';
 const body=Object.entries(stats).sort((a,b)=>b[1].streams-a[1].streams).map(([id,s])=>'<tr><td>'+escapeHtml(s.title)+'</td><td>'+s.streams.toLocaleString()+'</td><td>'+s.devices.size.toLocaleString()+'</td><td>'+(s.seconds/60).toFixed(1)+' min</td><td>'+s.last7.toLocaleString()+'</td><td>'+(s.last?new Date(s.last).toLocaleString():"—")+'</td></tr>').join("");
 const table='<section class="panel"><div class="panel-heading"><div><h2>Performance by song</h2><p>Streams, listener devices and listening time for each release.</p></div></div><div class="table-wrap"><table><thead><tr><th>SONG</th><th>STREAMS</th><th>UNIQUE DEVICES</th><th>LISTENING TIME</th><th>LAST 7 DAYS</th><th>LAST STREAM</th></tr></thead><tbody>'+(body||'<tr><td colspan="6" style="text-align:center;padding:28px">No qualifying streams yet. A stream is recorded after 30 seconds of playback.</td></tr>')+'</tbody></table></div></section>';
 host.innerHTML=cards+table+'<p class="demo-note">Privacy and accuracy: one browser/device is counted as one listener. Reinstalling the app or clearing browser data may create a new device identity. Listener sign-in will be required for person-level unique listener counts. Stream totals are not royalty-audit figures.</p>';
 renderAll();
}

function openModal(title,copy){
 $("#modal-title").textContent=title;$("#modal-copy").textContent=copy;
 $("#modal-backdrop").querySelectorAll("[data-delete-draft-release],[data-delete-draft-track],[data-remove-live-track]").forEach(button=>button.remove());
 $("#modal-ok").textContent="Got it";
 $("#modal-backdrop").classList.add("show");
}
function addDraftDeleteAction(kind,id){
 const button=document.createElement("button");
 button.type="button";button.className="outline-button draft-delete-button";
 button.dataset[kind==="release"?"deleteDraftRelease":"deleteDraftTrack"]=id;
 button.textContent="Delete draft";
 $("#modal-ok").before(button);
}

function addLiveRemoveAction(trackId,title){const button=document.createElement("button");button.type="button";button.className="outline-button draft-delete-button";button.dataset.removeLiveTrack=trackId;button.textContent=title?"Remove: "+title:"Remove released song";$("#modal-ok").before(button)}
async function removeLiveTrack(trackId,button){const track=releases.find(item=>item.id===trackId);if(!track||track.status!=="approved"||!currentArtist||!currentUser)return;const confirmed=window.confirm('REMOVE THIS RELEASED SONG?\n\nIt will be removed from the public AfroVibez catalogue and your active Studio releases. Existing stream history and records will be preserved. Uploaded audio and artwork will remain stored for historical integrity. This cannot be undone from Studio.\n\nContinue?');if(!confirmed)return;button.disabled=true;button.textContent="Removing…";try{const {data,error}=await supabase.rpc("artist_remove_live_studio_track",{p_track_id:trackId});if(error)throw error;if(!data)throw new Error("Only approved songs owned by your account can be removed.");$("#modal-backdrop").classList.remove("show");await loadReleases();toast("Released song removed from the public catalogue. Historical stream records were preserved.")}catch(error){button.disabled=false;button.textContent="Remove released song";toast(error.message||"Could not remove this released song.")}}
async function deleteDraftRelease(releaseId,button){
 const release=groupedReleases.find(item=>item.id===releaseId);
 if(!release||release.status!=="draft"||!currentArtist||!currentUser)return;
 const confirmed=window.confirm('DELETE THIS DRAFT?\\n\\nThis will delete the entire '+(release.release_type||"release")+' draft, including every song and its uploaded audio and artwork. This cannot be undone. Submitted or approved releases cannot be deleted here.\\n\\nContinue?');
 if(!confirmed)return;
 button.disabled=true;button.textContent="Deleting…";
 try{
  const {data:tracks,error:tracksError}=await supabase.from("studio_tracks").select("audio_path,artwork_path").eq("release_id",releaseId).eq("artist_id",currentArtist.id);
  if(tracksError)throw tracksError;
  const {data,error}=await supabase.rpc("artist_delete_studio_release",{p_release_id:releaseId});
  if(error)throw error;
  if(!data)throw new Error("This draft could not be deleted. Only drafts owned by your account can be deleted.");
  const audioPaths=[...new Set((tracks||[]).map(track=>track.audio_path).filter(Boolean))];
  const artworkPaths=[...new Set([release.artwork_path,...(tracks||[]).map(track=>track.artwork_path)].filter(Boolean))];
  const cleanup=[];
  if(audioPaths.length)cleanup.push(supabase.storage.from("studio-audio").remove(audioPaths));
  if(artworkPaths.length)cleanup.push(supabase.storage.from("studio-artwork").remove(artworkPaths));
  const results=await Promise.all(cleanup);
  const cleanupFailed=results.some(result=>result.error);
  $("#modal-backdrop").classList.remove("show");
  const wasEditing=releases.some(track=>track.release_id===releaseId&&track.id===editingReleaseId);
  await loadReleases();
  if(wasEditing){resetReleaseEditor();showPage("releases");}
  toast(cleanupFailed?"Draft deleted. Some unused media files need cleanup support.":"Draft and its uploaded media deleted.");
 }catch(error){
  button.disabled=false;button.textContent="Delete draft";
  toast(error.message||"Could not delete this draft.");
 }
}
async function deleteDraftTrack(trackId,button){
 const track=releases.find(item=>item.id===trackId);
 if(!track||track.status!=="draft"||!currentArtist)return;
 const confirmed=window.confirm('DELETE THIS DRAFT SONG?\\n\\nThis permanently removes the draft song and its uploaded audio and artwork from your Studio account. This cannot be undone.\\n\\nContinue?');
 if(!confirmed)return;
 button.disabled=true;button.textContent="Deleting…";
 try{
  const {data,error}=await supabase.rpc("artist_delete_studio_track",{p_track_id:trackId});
  if(error)throw error;
  if(!data)throw new Error("This draft song could not be deleted.");
  const cleanup=[];
  if(track.audio_path)cleanup.push(supabase.storage.from("studio-audio").remove([track.audio_path]));
  if(track.artwork_path)cleanup.push(supabase.storage.from("studio-artwork").remove([track.artwork_path]));
  const results=await Promise.all(cleanup);
  const cleanupFailed=results.some(result=>result.error);
  $("#modal-backdrop").classList.remove("show");
  await loadReleases();
  toast(cleanupFailed?"Draft song deleted. Some unused media files need cleanup support.":"Draft song and its uploaded media deleted.");
 }catch(error){
  button.disabled=false;button.textContent="Delete draft";
  toast(error.message||"Could not delete this draft song.");
 }
}

$("#modal-backdrop").addEventListener("click",event=>{
 const liveButton=event.target.closest("[data-remove-live-track]");
 if(liveButton){void removeLiveTrack(liveButton.dataset.removeLiveTrack,liveButton);return;}
 const releaseButton=event.target.closest("[data-delete-draft-release]");
 if(releaseButton){void deleteDraftRelease(releaseButton.dataset.deleteDraftRelease,releaseButton);return;}
 const trackButton=event.target.closest("[data-delete-draft-track]");
 if(trackButton){void deleteDraftTrack(trackButton.dataset.deleteDraftTrack,trackButton);}
});
$("#modal-close").addEventListener("click",()=>$("#modal-backdrop").classList.remove("show"));$("#modal-ok").addEventListener("click",()=>$("#modal-backdrop").classList.remove("show"));$("#modal-backdrop").addEventListener("click",e=>{if(e.target.id==="modal-backdrop")e.currentTarget.classList.remove("show")});
let notificationChannel=null;
let notificationPollTimer=null;
function showNotificationToast(notification){
 if(!notification||!currentUser)return;
 const key="afrovibe.notification-toast."+currentUser.id+"."+notification.id;
 if(sessionStorage.getItem(key))return;
 sessionStorage.setItem(key,"1");
 const approved=(notification.title||"").toLowerCase().includes("approved");
 toast((notification.title||"Release update")+" — "+(notification.message||"Your release status has changed."),{celebration:approved,duration:approved?6500:5000});
}
async function refreshNotificationBadge(){
 if(!currentUser||!supabase)return;
 const {count,error}=await supabase.from("studio_notifications").select("id",{count:"exact",head:true}).eq("user_id",currentUser.id).is("read_at",null);
 if(error)return;
 const badge=$("#notifications em");
 if(badge){badge.style.display=count?"block":"none";badge.setAttribute("aria-label",count?count+" unread notifications":"No unread notifications");}
}
function stopNotificationRealtime(){
 if(notificationChannel&&supabase){supabase.removeChannel(notificationChannel);notificationChannel=null;}
 if(notificationPollTimer){clearInterval(notificationPollTimer);notificationPollTimer=null;}
}
function startNotificationRealtime(){
 if(!currentUser||!supabase)return;
 if(notificationChannel)stopNotificationRealtime();
 notificationChannel=supabase.channel("studio-notifications-"+currentUser.id).on("postgres_changes",{event:"INSERT",schema:"public",table:"studio_notifications",filter:"user_id=eq."+currentUser.id},payload=>{
  showNotificationToast(payload.new);
  void refreshNotificationBadge();
 }).subscribe();
 if(!notificationPollTimer)notificationPollTimer=setInterval(()=>{if(currentUser)void checkReviewNotifications()},45000);
 void refreshNotificationBadge();
}
async function openNotifications(){
 if(!currentUser){openModal("Sign in for notifications","Release updates are linked to your artist account. Sign in to see submission and review activity.");return;}
 const {data,error}=await supabase.from("studio_notifications").select("*").eq("user_id",currentUser.id).order("created_at",{ascending:false}).limit(20);
 if(error){toast("Notifications could not be loaded: "+error.message);return;}
 const items=data||[];
 if(!items.length){openModal("No release updates yet","When the AfroVibez review team updates one of your releases, the notification will appear here.");return;}
 const lines=items.map(n=>(n.title||"Release update")+"\\n"+n.message+" · "+new Date(n.created_at).toLocaleString());
 const unread=items.filter(n=>!n.read_at).map(n=>n.id);
 if(unread.length){await supabase.from("studio_notifications").update({read_at:new Date().toISOString()}).in("id",unread);await refreshNotificationBadge();}
 openModal("Release notifications",lines.join("\\n\\n"));
}
async function checkReviewNotifications(){
 if(!currentUser)return;
 const {data,error}=await supabase.from("studio_notifications").select("id,title,message,created_at").eq("user_id",currentUser.id).is("read_at",null).order("created_at",{ascending:false}).limit(20);
 if(error)return;
 const badge=$("#notifications em");
 if(badge){badge.style.display=data?.length?"block":"none";badge.setAttribute("aria-label",data?.length?data.length+" unread notifications":"No unread notifications");}
 if(data?.length)showNotificationToast(data[0]);
}
$("#notifications").addEventListener("click",openNotifications);
$("#profile-menu").addEventListener("click",()=>showPage("artist-profile"));
const cityCountryCodes=new Map();
let cityCountryCodesLoaded=false;
async function getCountryCode(country){
 if(!cityCountryCodesLoaded){
  try{const r=await fetch("https://countries.dev/countries?fields=name,alpha2Code");if(r.ok){const rows=await r.json();if(Array.isArray(rows)){rows.forEach(c=>{if(c.name&&c.alpha2Code)cityCountryCodes.set(c.name.toLowerCase(),c.alpha2Code);});cityCountryCodesLoaded=true;}}}catch{}
 }
 const normalized=String(country||"").trim().toLowerCase();
 if(cityCountryCodes.has(normalized))return cityCountryCodes.get(normalized);
 const aliases={"united states":"US","united states of america":"US","united kingdom":"GB","south korea":"KR","north korea":"KP","russia":"RU","iran":"IR","laos":"LA","vietnam":"VN","czechia":"CZ","turkiye":"TR","türkiye":"TR","democratic republic of the congo":"CD","republic of the congo":"CG","côte d’ivoire":"CI","ivory coast":"CI"};
 return aliases[normalized]||"";
}
async function loadCities(country,selectedCity=""){
 const select=$("#profile-city"),other=$("#profile-city-other");if(!select||!other)return;
 const key="afrovibe.cities.v2."+String(country||"").toLowerCase();
 select.innerHTML='<option value="">'+(country?"Loading cities…":"Choose a country first")+'</option>';select.disabled=!country;other.hidden=true;other.value="";if(!country)return;
 const cached=(()=>{try{const x=JSON.parse(localStorage.getItem(key)||"null");return x&&Date.now()-x.savedAt<7*86400000&&Array.isArray(x.cities)?x.cities:null;}catch{return null;}})();
 let cities=cached||[];
 if(!cached){
  try{
   const response=await fetch("https://countriesnow.space/api/v0.1/countries/cities",{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({country}),signal:AbortSignal.timeout(12000)});
   if(!response.ok)throw new Error("Primary city provider returned "+response.status);
   const result=await response.json();if(result.error||!Array.isArray(result.data)||!result.data.length)throw new Error("Primary city provider returned no city list");
   cities=result.data.map(x=>String(x).trim()).filter(Boolean);
  }catch(primaryError){
   try{
    const code=await getCountryCode(country);if(!code)throw new Error("Country code unavailable");
    const response=await fetch("https://countries.dev/cities?country="+encodeURIComponent(code)+"&limit=100",{headers:{"Accept":"application/json"},signal:AbortSignal.timeout(12000)});
    if(!response.ok)throw new Error("Fallback city provider returned "+response.status);
    const result=await response.json();if(!Array.isArray(result)||!result.length)throw new Error("Fallback returned no city list");
    cities=result.map(x=>String(x.name||x.city||"").trim()).filter(Boolean);
   }catch(fallbackError){
    select.innerHTML='<option value="">City list could not load — tap to retry</option><option value="__other__">Enter city manually</option>';select.disabled=false;select.value="";select.dataset.retryCountry=country;other.hidden=true;other.value=selectedCity;return;
   }
  }
  cities=[...new Set(cities)].sort((a,b)=>a.localeCompare(b));
  try{localStorage.setItem(key,JSON.stringify({savedAt:Date.now(),cities}));}catch{}
 }
 if(selectedCity&&!cities.some(c=>c.toLowerCase()===selectedCity.toLowerCase()))cities.push(selectedCity);
 cities=[...new Set(cities)].sort((a,b)=>a.localeCompare(b));
 select.innerHTML='<option value="">Choose a city</option>'+cities.map(city=>'<option value="'+escapeHtml(city)+'">'+escapeHtml(city)+'</option>').join("")+'<option value="__other__">My city is not listed</option>';
 select.disabled=false;select.dataset.retryCountry="";
 if(selectedCity){const match=cities.find(city=>city.toLowerCase()===selectedCity.toLowerCase());if(match)select.value=match;else{select.value="__other__";other.hidden=false;other.value=selectedCity;}}
}
$("#profile-country").addEventListener("change",()=>{void loadCities($("#profile-country").value);});
$("#profile-city").addEventListener("click",()=>{const country=$("#profile-city").dataset.retryCountry;if(country)void loadCities(country);});
$("#profile-city").addEventListener("change",()=>{$("#profile-city-other").hidden=$("#profile-city").value!=="__other__";if($("#profile-city").value!=="__other__")$("#profile-city-other").value="";});
function setFile(input,title,subtitle){const files=Array.from(input.files||[]);if(!files.length)return;const max=input.id==="audio-file"?500*1024*1024:15*1024*1024;const audio=/\.(mp3|wav|flac|aiff|aif|m4a|aac|ogg)$/i;const image=/\.(jpg|jpeg|png|webp)$/i;const bad=files.find(f=>!(input.id==="audio-file"?audio:image).test(f.name)||f.size>max);if(bad){toast("Unsupported file format or file too large.");input.value="";return}title.textContent=files.length===1?files[0].name:files.length+" files selected";subtitle.textContent=files.map(f=>f.name+" ("+(f.size/1048576).toFixed(1)+" MB)").join(" · ")}
$("#browse-audio").addEventListener("click",()=>$("#audio-file").click());$("#browse-art").addEventListener("click",()=>$("#art-file").click());$("#browse-profile-photo").addEventListener("click",()=>$("#profile-photo").click());
$("#profile-photo").addEventListener("change",()=>setFile($("#profile-photo"),$("#profile-photo-title"),$("#profile-photo-subtitle")));

$("#audio-file").addEventListener("change",()=>{
 const chosen=Array.from($("#audio-file").files||[]);
 if($("#release-type").value==="Single"&&chosen.length>1){
  $("#audio-file").value="";
  $("#audio-title").textContent="Drop your audio file here · Required";
  $("#audio-subtitle").textContent="A Single accepts exactly one audio file. Choose one track.";
  toast("Only one audio file is allowed for a Single release.");
  renderSelectedTrackTitles();return;
 }
 setFile($("#audio-file"),$("#audio-title"),$("#audio-subtitle"));const file=$("#audio-file").files?.[0];if(file&&$("#release-type").value==="Single"&&!$("#track-title").value.trim())$("#track-title").value=file.name.replace(/\.[^.]+$/,"").replace(/[_-]+/g," ").trim();});
$("#import-audio-link").addEventListener("click",async()=>{
 const url=$("#audio-source-url").value.trim(),button=$("#import-audio-link");
 if(!url){toast("Paste a direct audio-file download URL first.");return;}
 let parsed;try{parsed=new URL(url);if(!["https:","http:"].includes(parsed.protocol))throw new Error();}catch{toast("Enter a valid HTTP or HTTPS audio URL.");return;}
 const original=button.textContent;button.disabled=true;button.textContent="Importing original audio…";
 try{
  const response=await fetch(parsed.href,{method:"GET",mode:"cors",credentials:"omit"});
  if(!response.ok)throw new Error("The source returned HTTP "+response.status+".");
  const blob=await response.blob();
  if(!blob.size||blob.size>500*1024*1024)throw new Error("Audio must be non-empty and no larger than 500 MB.");
  const allowed=["mp3","wav","flac","aiff","aif","m4a","aac","ogg"];
  const disposition=response.headers.get("content-disposition")||"";
  const match=disposition.match(/filename\*?=(?:UTF-8''|["']?)([^;"']+)/i);
  let filename=match?decodeURIComponent(match[1].replace(/^["']|["']$/g,"")):decodeURIComponent(parsed.pathname.split("/").pop()||"imported-audio");
  if(!/\.(mp3|wav|flac|aiff|aif|m4a|aac|ogg)$/i.test(filename)){
   const mime=(blob.type||"").split(";")[0].toLowerCase();
   const ext={"audio/mpeg":"mp3","audio/wav":"wav","audio/x-wav":"wav","audio/flac":"flac","audio/aiff":"aiff","audio/mp4":"m4a","audio/aac":"aac","audio/ogg":"ogg"}[mime];
   if(!ext)throw new Error("The link did not return a recognized audio file. Use a direct downloadable audio-file URL.");
   filename+="."+ext;
  }
  if(!allowed.includes(filename.split(".").pop().toLowerCase()))throw new Error("Unsupported audio format.");
  const file=new File([blob],filename,{type:blob.type||"application/octet-stream",lastModified:Date.now()});
  const transfer=new DataTransfer();transfer.items.add(file);$("#audio-file").files=transfer.files;
  $("#audio-file").dispatchEvent(new Event("change",{bubbles:true}));$("#audio-source-url").value="";
  toast("Original audio imported without re-encoding. Check the file name before submitting.");
 }catch(error){
  const msg=error?.message||"Could not import that link.";
  toast(msg.includes("Failed to fetch")||msg.includes("CORS")?"This source blocks direct browser import (CORS or sign-in protection). Export/download the original audio from the source and upload that file instead; AfroVibe does not compress or re-encode it.":msg);
 }finally{button.disabled=false;button.textContent=original;}
});
$("#art-file").addEventListener("change",()=>setFile($("#art-file"),$("#art-title"),$("#art-subtitle")));
["audio-drop","art-drop","profile-photo-drop"].forEach(id=>{const box=$("#"+id);if(!box)return;box.addEventListener("dragover",e=>{e.preventDefault();box.style.borderColor="#2563eb"});box.addEventListener("dragleave",()=>box.style.borderColor="");box.addEventListener("drop",e=>{e.preventDefault();box.style.borderColor="";const files=Array.from(e.dataTransfer.files||[]);if(!files.length)return;const input=$(id==="audio-drop"?"#audio-file":id==="art-drop"?"#art-file":"#profile-photo");if(id==="audio-drop"&&$("#release-type").value==="Single"&&files.length>1){toast("A Single release accepts exactly one audio file. Drop one song at a time.");return;}const transfer=new DataTransfer();(id==="audio-drop"?files:files.slice(0,1)).forEach(file=>transfer.items.add(file));input.files=transfer.files;input.dispatchEvent(new Event("change"))})});
function addAuthUi(){const top=$(".top-actions");const button=document.createElement("button");button.className="outline-button";button.id="auth-action";button.textContent="Sign in";top.prepend(button);const style=document.createElement("style");style.textContent="#auth-panel{position:fixed;inset:0;background:#10182899;z-index:10000;display:none;align-items:center;justify-content:center;padding:20px}#auth-panel .auth-card{background:white;color:#172033;border-radius:18px;padding:28px;width:min(440px,100%);box-shadow:0 20px 70px #0003}#auth-panel input{width:100%;padding:12px;border:1px solid #d0d5dd;border-radius:9px;margin:7px 0 14px}#auth-panel button{margin:5px 8px 0 0}#auth-panel .auth-row{display:flex;gap:8px;flex-wrap:wrap}";document.head.append(style);const panel=document.createElement("div");panel.id="auth-panel";panel.innerHTML='<div class="auth-card"><h2 id="auth-heading">Artist sign in</h2><p id="auth-copy">Create an account to manage your music releases.</p><label>Email<input id="auth-email" type="email" autocomplete="email" required></label><label>Password<input id="auth-password" type="password" minlength="8" autocomplete="current-password" required></label><div class="auth-row"><button class="primary-button" id="auth-submit">Sign in</button><button class="outline-button" id="auth-toggle">Create account</button><button class="outline-button" id="auth-cancel">Cancel</button></div></div>';document.body.append(panel);$("#auth-action").addEventListener("click",()=>currentUser?signOut():showAuthDialog());$("#auth-cancel").addEventListener("click",()=>panel.style.display="none");$("#auth-toggle").addEventListener("click",()=>{const signup=$("#auth-submit").dataset.mode!=="signup";$("#auth-submit").dataset.mode=signup?"signup":"signin";$("#auth-submit").textContent=signup?"Create account":"Sign in";$("#auth-heading").textContent=signup?"Create your artist account":"Artist sign in";$("#auth-copy").textContent=signup?"Use your email and a password of at least 8 characters.":"Sign in to your AfroVibe Studio account."});$("#auth-submit").addEventListener("click",handleAuth)}
function showAuthDialog(){if(!currentUser){$("#auth-panel").style.display="flex";$("#auth-submit").dataset.mode="signin";$("#auth-submit").textContent="Sign in"}}
async function handleAuth(){if(!supabase){toast("Secure connection is unavailable. Please try again shortly.");return;}const email=$("#auth-email").value.trim();const password=$("#auth-password").value;if(!email||password.length<8){toast("Enter a valid email and a password of at least 8 characters.");return}const signup=$("#auth-submit").dataset.mode==="signup";$("#auth-submit").disabled=true;try{const result=signup?await supabase.auth.signUp({email,password,options:{data:{display_name:email.split("@")[0]},emailRedirectTo:"https://afrovibez-studio.vercel.app/"}}):await supabase.auth.signInWithPassword({email,password});if(result.error)throw result.error;if(signup&&!result.data.session){toast("Account created. Check your email to confirm it, then sign in.");$("#auth-panel").style.display="none"}else{$("#auth-panel").style.display="none";await loadAccount();toast(signup?"Artist account created.":"Welcome back.")}}catch(e){toast(e.message||"Authentication failed.")}finally{$("#auth-submit").disabled=false}}
async function signOut(){if(!supabase){toast("Secure connection is unavailable.");return;}stopNotificationRealtime();await supabase.auth.signOut();currentUser=null;currentArtist=null;releases=[];$("#auth-action").textContent="Sign in";renderAll();toast("Signed out.")}
async function loadAccount(){const {data:{user}}=await supabase.auth.getUser();currentUser=user;if(!user){stopNotificationRealtime();$("#auth-action").textContent="Sign in";return}$("#auth-action").textContent="Sign out";const {data,error}=await supabase.from("studio_artists").select("*").eq("owner_user_id",user.id).maybeSingle();if(error)throw error;currentArtist=data;startNotificationRealtime();await renderArtistIdentity();if(data){await loadReleases();if(!releases.length)showPage("upload");$("#artist-name").value=data.stage_name||"";$("#profile-stage-name").value=data.stage_name||"";$("#profile-bio").value=data.bio||"";$("#profile-country").value=data.country||"";void loadCities(data.country||"",data.city||"");$("#profile-language").value=data.primary_language||"";$("#profile-artist-type").value=data.artist_type||"";$("#profile-city").value=data.city||"";$("#profile-contact").value=data.contact_email||"";$("#profile-legal-name").value=data.legal_name||"";$("#profile-website").value=data.website||"";$("#profile-instagram").value=data.instagram||"";$("#profile-tiktok").value=data.tiktok||"";$("#profile-youtube").value=data.youtube||"";$("#profile-facebook").value=data.facebook||"";$("#profile-music-link").value=data.music_link||"";$("#profile-management").value=data.management||"";$("#artist-name").value=data.stage_name||"";await loadOverview()}else{releases=[];renderAll();await loadOverview();showPage("artist-profile");toast("Welcome to AfroVibe Studio. Complete your artist profile before uploading music.");}}
function showValidation(id,items){const box=$("#"+id);if(!box)return;if(!items.length){box.hidden=true;box.innerHTML="";return;}box.hidden=false;box.innerHTML='<strong>Please complete these required items:</strong><ul>'+items.map(x=>'<li>'+escapeHtml(x)+'</li>').join("")+'</ul>';}
async function saveArtistProfile(){
 if(!supabase){toast("Studio backend is not connected. Refresh and sign in again.");return;}
 const sessionResult=await supabase.auth.getSession();
 if(sessionResult.error)throw sessionResult.error;
 let session=sessionResult.data.session;
 if(!session){showAuthDialog();toast("Your session expired. Sign in again before saving.");return;}
 if(session.expires_at&&session.expires_at*1000<Date.now()+60000){
  const refreshed=await supabase.auth.refreshSession();
  if(refreshed.error)throw refreshed.error;
  session=refreshed.data.session;
 }
 const verifiedUser=session?.user;
 if(!verifiedUser?.id){showAuthDialog();toast("Could not verify your signed-in account. Sign in again.");return;}
 currentUser=verifiedUser;
 const stage=$("#profile-stage-name").value.trim(),bio=$("#profile-bio").value.trim(),type=$("#profile-artist-type").value,country=$("#profile-country").value.trim(),city=($("#profile-city").value==="__other__"?$("#profile-city-other").value:$("#profile-city").value).trim(),email=$("#profile-contact").value.trim(),photo=$("#profile-photo").files[0];
 const missing=[];
 if(!stage)missing.push("Artist / stage name");if(!type)missing.push("Artist type");if(!country)missing.push("Country");if(!city)missing.push("City");if(city&&country&&city.toLowerCase()===country.toLowerCase()&&!["singapore","monaco","vatican city","san marino","andorra","liechtenstein","luxembourg","malta","bahrain","kuwait","qatar"].includes(country.toLowerCase()))missing.push("Choose a city within the selected country, not the country name.");if(!bio)missing.push("Artist biography");
 if(!email||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))missing.push("Valid professional contact email");
 if(!photo&&!currentArtist?.avatar_path)missing.push("Artist profile photo");
 if(!$("#profile-consent").checked)missing.push("Profile photo and information permission confirmation");
 if(missing.length){showValidation("profile-validation",missing);toast("Your artist profile is not complete yet.");return;}
 showValidation("profile-validation",[]);
 if(photo&&(!/^image\/(jpeg|png|webp)$/.test(photo.type)||photo.size>15*1024*1024)){showValidation("profile-validation",["Profile photo must be JPG, PNG or WEBP and no larger than 15 MB."]);return;}
 const previousAvatar=currentArtist?.avatar_path||null;
 // Save the artist row FIRST. The private Storage policy requires the artist's
 // database UUID in the object path, so uploading a first profile photo before
 // this row exists (or using the auth UUID instead) was rejected by RLS.
 const payload={owner_user_id:currentUser.id,stage_name:stage,legal_name:$("#profile-legal-name").value.trim(),artist_type:type,country,city,primary_language:$("#profile-language").value.trim(),bio,avatar_path:currentArtist?.avatar_path||null,website:$("#profile-website").value.trim(),instagram:$("#profile-instagram").value.trim(),tiktok:$("#profile-tiktok").value.trim(),youtube:$("#profile-youtube").value.trim(),facebook:$("#profile-facebook").value.trim(),music_link:$("#profile-music-link").value.trim(),management:$("#profile-management").value.trim(),contact_email:email,profile_consent:true,profile_consent_at:new Date().toISOString()};
 const saved=await supabase.from("studio_artists").upsert(payload,{onConflict:"owner_user_id"}).select().single();
 if(saved.error||!saved.data){if(saved.error){console.error("[studio-profile] artist row save rejected",saved.error);if(saved.error.message?.includes("row-level security"))throw new Error("Supabase blocked the artist profile row. Your session or artist ownership policy needs correction.");throw saved.error;}throw new Error("The database did not confirm that your artist profile was saved.");}
 let data=saved.data,avatar_path=data.avatar_path||null,uploadedPhotoPath=null;
 if(photo){
  const safeName=photo.name.replace(/[^a-zA-Z0-9._-]/g,"_"),path=data.id+"/"+crypto.randomUUID()+"-"+safeName;
  const upload=await supabase.storage.from("studio-artwork").upload(path,photo,{upsert:false});
  if(upload.error){console.error("[studio-profile] avatar upload rejected",upload.error);currentArtist=data;throw new Error("Your artist details were saved, but the profile photo upload was blocked: "+upload.error.message+". You can retry the photo without losing your profile details.");}
  uploadedPhotoPath=path;avatar_path=path;
  const photoSave=await supabase.from("studio_artists").update({avatar_path}).eq("id",data.id).eq("owner_user_id",currentUser.id).select().single();
  if(photoSave.error||!photoSave.data){await supabase.storage.from("studio-artwork").remove([uploadedPhotoPath]);currentArtist=data;throw new Error("Your artist details were saved, but the photo path could not be saved. Please retry the photo.");}
  data=photoSave.data;
 }
 currentArtist=data;await renderArtistIdentity();$("#artist-name").value=stage;if(previousAvatar&&previousAvatar!==avatar_path){try{await supabase.storage.from("studio-artwork").remove([previousAvatar]);}catch(err){console.warn("Old profile image cleanup deferred",err);}}$("#profile-photo").value="";$("#profile-photo-title").textContent="Artist profile photo saved";$("#profile-photo-subtitle").textContent="Your photo is securely saved.";toast("Artist profile saved. Taking you to Upload Music…");showPage("upload");
}
$("#save-artist-profile").addEventListener("click",async()=>{try{await saveArtistProfile()}catch(e){toast(e.message||"Could not save artist profile.")}});
let selectedTrackFiles=[];
function renderSelectedTrackTitles(){
 const host=$("#multi-track-list");if(!host)return;
 const type=$("#release-type").value,files=Array.from($("#audio-file").files||[]);
 const audioInput=$("#audio-file");
 if(type==="Single"){audioInput.removeAttribute("multiple");host.innerHTML="";}
 else{audioInput.setAttribute("multiple","");}
 selectedTrackFiles=files;
 if(type==="Single"){$("#audio-subtitle").textContent="MP3, WAV, FLAC, AIFF, M4A, AAC or OGG · Exactly one track";return;}
 const sharedGenre=$("#genre").value||"",sharedExplicit=$("#explicit").value||"";
 host.innerHTML=files.length?'<div class="multi-track-heading"><b>Tracklist & individual song details</b><small>All selected songs are uploaded together as one '+escapeHtml(type)+'. Use the ↑/↓ controls beside each song to set the final track order. All songs are submitted together. Each song keeps its own title, credits and ISRC.</small></div>'+files.map((file,index)=>{
  const base=escapeHtml(file.name.replace(/\.[^.]+$/,""));
  return '<article class="multi-track-card" data-track-row="'+index+'"><div class="multi-track-card-head"><span class="track-number">'+String(index+1).padStart(2,"0")+'</span><div class="multi-track-name"><input type="text" data-track-title="'+index+'" value="'+base+'" aria-label="Track '+(index+1)+' title" required><small>'+escapeHtml(file.name)+' · '+(file.size/1024/1024).toFixed(1)+' MB</small></div><div class="track-order-controls"><button type="button" data-track-move="up" aria-label="Move track '+(index+1)+' up" '+(index===0?'disabled':'')+'>↑</button><button type="button" data-track-move="down" aria-label="Move track '+(index+1)+' down" '+(index===files.length-1?'disabled':'')+'>↓</button></div></div><div class="multi-track-fields"><label><span>Primary artist</span><input data-track-primary-artist value="'+escapeHtml(currentArtist?.stage_name||"")+'" placeholder="Artist performing this song" required></label><label><span>Genre</span><input data-track-genre placeholder="Use release default: '+escapeHtml(sharedGenre||"choose above")+'"></label><label><span>Explicit content</span><select data-track-explicit><option value="">Use release default: '+escapeHtml(sharedExplicit||"choose above")+'</option><option value="Clean">Clean</option><option value="Explicit">Explicit</option><option value="Instrumental">Instrumental</option></select></label><label><span>Featured artists</span><input data-track-featured placeholder="Use release credits or enter names"></label><label><span>Producer(s)</span><input data-track-producers placeholder="Use release credits or enter names"></label><label><span>Songwriter(s)</span><input data-track-songwriters placeholder="Use release credits or enter names"></label><label><span>Composer(s)</span><input data-track-composers placeholder="Use release credits or enter names"></label><label><span>Track ISRC</span><input data-track-isrc placeholder="Unique ISRC for this song"></label><label class="track-lyrics-field"><span>Lyrics (optional)</span><textarea data-track-lyrics rows="2" placeholder="Lyrics for this song"></textarea></label></div></article>';
 }).join(""):'<p class="field-help">Choose all audio files for this '+escapeHtml(type)+' in one selection. The tracklist will appear here for ordering and individual song details.</p>';
}
function syncTrackOrderFromCards(){
 const host=$("#multi-track-list"),cards=Array.from(host.querySelectorAll("[data-track-row]")),previousFiles=selectedTrackFiles.slice();
 const reordered=cards.map(card=>previousFiles[Number(card.dataset.trackRow)]).filter(Boolean);
 if(reordered.length!==cards.length){toast("Track order could not be updated. Please reselect your audio files.");return;}
 selectedTrackFiles=reordered;
 const transfer=new DataTransfer();reordered.forEach(file=>transfer.items.add(file));$("#audio-file").files=transfer.files;
 cards.forEach((card,index)=>{
  card.dataset.trackRow=String(index);
  card.querySelector(".track-number").textContent=String(index+1).padStart(2,"0");
  card.querySelector('[data-track-move="up"]').disabled=index===0;
  card.querySelector('[data-track-move="down"]').disabled=index===cards.length-1;
  card.querySelector('[data-track-move="up"]').setAttribute("aria-label","Move track "+(index+1)+" up");
  card.querySelector('[data-track-move="down"]').setAttribute("aria-label","Move track "+(index+1)+" down");
 });
}
$("#multi-track-list").addEventListener("click",event=>{
 const button=event.target.closest("[data-track-move]");if(!button)return;
 const card=button.closest("[data-track-row]");if(!card)return;
 const cards=Array.from($("#multi-track-list").querySelectorAll("[data-track-row]")),index=cards.indexOf(card),next=cards[index+(button.dataset.trackMove==="up"?-1:1)];
 if(!next)return;
 if(button.dataset.trackMove==="up")next.before(card);else next.after(card);
 try{syncTrackOrderFromCards()}catch(error){toast("Your browser could not reorder these files. Reselect them in the desired order.");}
});
$("#release-type").addEventListener("change",()=>{
 const input=$("#audio-file"),files=Array.from(input.files||[]);
 if($("#release-type").value==="Single"&&files.length>1){
  input.value="";selectedTrackFiles=[];
  $("#audio-title").textContent="Drop your audio file here · Required";
  $("#audio-subtitle").textContent="Single releases accept exactly one audio file. Choose one track.";
  $("#multi-track-list").innerHTML="";
  toast("A Single can contain only one song. Your previous multi-track selection was cleared; choose one audio file.");
 }
 renderSelectedTrackTitles();
});
renderSelectedTrackTitles();
$("#audio-file").addEventListener("change",()=>{
 const input=$("#audio-file"),files=Array.from(input.files||[]),type=$("#release-type").value||"Single";
 // Enforce the release type at the point of selection, not only at submission.
 if(type==="Single"&&files.length>1){
  input.value="";selectedTrackFiles=[];
  $("#audio-title").textContent="Drop your audio file here · Required";
  $("#audio-subtitle").textContent="A Single accepts exactly one audio file. The multiple-file selection was rejected.";
  $("#multi-track-list").innerHTML="";
  toast("Upload rejected: a Single can contain exactly one audio file. Select one file only.");
  return;
 }
 $("#audio-title").textContent=files.length?(files.length+" audio file"+(files.length===1?"":"s")+" selected"):"Drop your audio file here · Required";
 $("#audio-subtitle").textContent=files.length?(type==="Single"?"Exactly one track selected.":"Review the track order and titles below."):"MP3, WAV, FLAC, AIFF, M4A, AAC or OGG";
 selectedTrackFiles=files;
 renderSelectedTrackTitles();
});
async function getAudioDurationSeconds(file){
 if(!file)return null;
 return new Promise(resolve=>{
  const audio=document.createElement("audio"),url=URL.createObjectURL(file);
  const finish=value=>{URL.revokeObjectURL(url);resolve(Number.isFinite(value)&&value>0?Math.round(value):null);};
  audio.preload="metadata";audio.onloadedmetadata=()=>finish(audio.duration);audio.onerror=()=>finish(null);audio.src=url;
 });
}
async function submitRelease(asDraft){
 if(!currentUser){showAuthDialog();toast("Sign in to save or submit a release.");return;}
 if(!currentArtist){showPage("artist-profile");toast("Complete and save your artist profile first.");return;}
 const existingTrack=editingReleaseId?releases.find(r=>r.id===editingReleaseId):null;
 const type=$("#release-type").value||"Single",files=Array.from($("#audio-file").files||[]);
 const artwork=$("#art-file").files[0]||null,releaseTitle=$("#track-title").value.trim(),genre=$("#genre").value,language=$("#language").value.trim(),releaseDate=$("#release-date").value,explicit=$("#explicit").value;
 const trackRows=Array.from($("#multi-track-list [data-track-row]")||[]);
 const trackMeta=type==="Single"?[{title:releaseTitle,genre,explicit_content:explicit,featured_artists:$("#featured-artists").value.trim(),producers:$("#producers").value.trim(),songwriters:$("#songwriters").value.trim(),composers:$("#composers").value.trim(),isrc:$("#isrc").value.trim(),lyrics:$("#lyrics").value.trim()}]:trackRows.map(row=>{
  const value=key=>row.querySelector("[data-track-"+key+"]")?.value.trim()||"";
  return {title:value("title"),primary_artist_name:value("primary-artist")||currentArtist?.stage_name||"",genre:value("genre")||genre,explicit_content:value("explicit")||explicit,featured_artists:value("featured")||$("#featured-artists").value.trim(),producers:value("producers")||$("#producers").value.trim(),songwriters:value("songwriters")||$("#songwriters").value.trim(),composers:value("composers")||$("#composers").value.trim(),isrc:value("isrc"),lyrics:value("lyrics")};
 });
 const trackTitles=trackMeta.map(track=>track.title);
 const durationSeconds=await Promise.all(files.map(file=>getAudioDurationSeconds(file)));
 const effectiveFiles=files.length?files:(existingTrack?[null]:[]);
 const missing=[];
 // Package cardinality is an invariant for drafts and submissions alike.
 const releaseTrackCount=effectiveFiles.length;
 if(type==="Single"&&releaseTrackCount!==1)missing.push("A Single must contain exactly one audio file.");
 if(type==="EP"&&(releaseTrackCount<2||releaseTrackCount>6))missing.push("An EP must contain between 2 and 6 tracks.");
 if(type==="Album"&&releaseTrackCount<7)missing.push("An Album must contain at least 7 tracks.");
 if(type==="Mixtape"&&releaseTrackCount<2)missing.push("A Mixtape must contain at least 2 tracks.");
 if(type==="Compilation"&&releaseTrackCount<2)missing.push("A Compilation must contain at least 2 tracks.");
 if(type==="Compilation"&&new Set(trackMeta.map(t=>(t.primary_artist_name||currentArtist.stage_name||"").trim().toLowerCase()).filter(Boolean)).size<2)missing.push("A Compilation must include at least two different primary artists.");
 if(trackMeta.length!==releaseTrackCount)missing.push("The track details do not match the selected audio files. Please reselect the files.");
 if(!asDraft){
  if(!currentArtist.stage_name||!currentArtist.artist_type||!currentArtist.country||!currentArtist.city||!currentArtist.bio||!currentArtist.avatar_path||!currentArtist.contact_email)missing.push("Complete all required artist profile details first.");
  if(!releaseTitle)missing.push("Release title");
  if(!genre)missing.push("Release genre");if(!type)missing.push("Release type");if(!language)missing.push("Language");if(!releaseDate)missing.push("Release date");
  if(trackTitles.some(x=>!x))missing.push("Every track needs a title.");
  trackMeta.forEach((track,index)=>{if(!track.genre)missing.push("Genre for track "+(index+1));if(!track.explicit_content)missing.push("Explicit-content classification for track "+(index+1));if(!track.producers&&!track.songwriters&&!track.composers)missing.push("At least one producer, songwriter or composer credit for track "+(index+1));});
  if(!artwork&&!existingTrack?.artwork_path)missing.push("Cover artwork");
  if(!$("#rights-check").checked)missing.push("Confirm that you own or have permission to distribute the audio and artwork");
  if(!$("#metadata-check").checked)missing.push("Confirm that all release metadata is accurate");
 }
 showValidation("release-validation",missing);if(missing.length){toast("Submission blocked. Complete the highlighted requirements.");return;}
 const allowedAudio=["mp3","wav","flac","aiff","aif","m4a","aac","ogg"],allowedArt=["jpg","jpeg","png","webp"];
 for(const file of files){const ext=file.name.split(".").pop().toLowerCase();if(!allowedAudio.includes(ext)||!file.size||file.size>500*1024*1024){showValidation("release-validation",["Each audio file must be a non-empty MP3, WAV, FLAC, AIFF, M4A, AAC or OGG file no larger than 500 MB."]);return;}}
 if(artwork){const ext=artwork.name.split(".").pop().toLowerCase();if(!allowedArt.includes(ext)||!artwork.size||artwork.size>15*1024*1024){showValidation("release-validation",["Artwork must be a non-empty JPG, PNG or WEBP image no larger than 15 MB."]);return;}}
 const button=asDraft?$("#save-draft"):$("#submit-release"),originalText=button.textContent;button.disabled=true;button.textContent=asDraft?"Saving release…":"Uploading release…";
 const uploadedAudio=[],uploadedArtwork=[];let parentId=null;
 try{
  let artworkPath=existingTrack?.artwork_path||null;
  if(artwork){const safe=artwork.name.replace(/[^a-zA-Z0-9._-]/g,"_"),path=currentArtist.id+"/"+crypto.randomUUID()+"-"+safe;const up=await supabase.storage.from("studio-artwork").upload(path,artwork,{upsert:false});if(up.error)throw up.error;artworkPath=path;uploadedArtwork.push(path);}
  const parentPayload={artist_id:currentArtist.id,title:releaseTitle,release_type:type,genre,language,artwork_path:artworkPath,release_date:releaseDate||null,description:$("#description").value.trim()||null,label_name:$("#label-name").value.trim()||null,upc:$("#upc").value.trim()||null,status:"draft",submitted_at:null};
  if(existingTrack?.release_id){
   const {data:parent,error}=await supabase.from("studio_releases").update(parentPayload).eq("id",existingTrack.release_id).select().single();if(error)throw error;parentId=parent.id;
  }else{
   const {data:parent,error}=await supabase.from("studio_releases").insert(parentPayload).select().single();if(error)throw error;parentId=parent.id;
  }
  const childRows=[];
  for(let i=0;i<effectiveFiles.length;i++){
   const file=effectiveFiles[i];let audioPath=existingTrack?.audio_path||null;
   if(file){const safe=file.name.replace(/[^a-zA-Z0-9._-]/g,"_"),path=currentArtist.id+"/"+crypto.randomUUID()+"-"+safe;const up=await supabase.storage.from("studio-audio").upload(path,file,{upsert:false});if(up.error)throw up.error;audioPath=path;uploadedAudio.push(path);}
   const track=trackMeta[i]||{};
   childRows.push({artist_id:currentArtist.id,release_id:parentId,track_number:i+1,title:track.title||releaseTitle,primary_artist_name:track.primary_artist_name||currentArtist.stage_name,genre:track.genre||genre,release_type:type,language,duration_seconds:durationSeconds[i]||existingTrack?.duration_seconds||null,featured_artists:track.featured_artists||null,producers:track.producers||null,songwriters:track.songwriters||null,composers:track.composers||null,label_name:$("#label-name").value.trim()||null,release_date:releaseDate||null,explicit_content:track.explicit_content||null,isrc:track.isrc||null,upc:$("#upc").value.trim()||null,lyrics:track.lyrics||null,description:$("#description").value.trim()||null,audio_path:audioPath,artwork_path:artworkPath,audio_filename:file?.name||existingTrack?.audio_filename||null,allow_downloads:$("#allow-downloads").checked,rights_confirmed:!asDraft&&$("#rights-check").checked,metadata_confirmed:!asDraft&&$("#metadata-check").checked,rights_confirmed_at:!asDraft?new Date().toISOString():null,metadata_confirmed_at:!asDraft?new Date().toISOString():null,status:asDraft?"draft":"pending",submitted_at:asDraft?null:new Date().toISOString()});
  }
  if(existingTrack){
   if(childRows.length!==1)throw new Error("A Single replacement must contain exactly one track.");
   const row=childRows[0];
   const {data:replaced,error}=await supabase.rpc("artist_replace_draft_release_track",{p_track_id:existingTrack.id,p_track:row});
   if(error)throw error;
   if(replaced!==true)throw new Error("The saved release could not be reconciled. Existing track records were left unchanged.");
   const {data:verifiedTracks,error:verifyError}=await supabase.from("studio_tracks").select("id,status").eq("release_id",parentId).neq("status","deleted");
   if(verifyError)throw verifyError;
   if((verifiedTracks||[]).length!==1)throw new Error("Database verification failed: this Single does not contain exactly one active saved track. No success was reported.");
  }else{
   const {error}=await supabase.from("studio_tracks").insert(childRows);if(error)throw error;
  }
  if(!asDraft){
   const {error:parentSubmitError}=await supabase.from("studio_releases").update({status:"pending",submitted_at:new Date().toISOString()}).eq("id",parentId);
   if(parentSubmitError)throw parentSubmitError;
  }
  editingReleaseId=asDraft&&existingTrack?existingTrack.id:null;
  await loadReleases();showValidation("release-validation",[]);
  toast(asDraft?"Release draft saved.":"Your complete "+type.toLowerCase()+" has been submitted for Management review.");
  if(!asDraft){
   $("#audio-file").value="";$("#art-file").value="";$("#audio-title").textContent="Drop your audio files here · Required";$("#art-title").textContent="Upload your own cover artwork";
   ["track-title","language","release-date","featured-artists","producers","songwriters","composers","label-name","isrc","upc","lyrics","description"].forEach(id=>$("#"+id).value="");
   $("#genre").value="";$("#explicit").value="";$("#release-type").value="Single";$("#allow-downloads").checked=true;$("#rights-check").checked=false;$("#metadata-check").checked=false;$("#multi-track-list").innerHTML="";editingReleaseId=null;showPage("releases");
  }
 }catch(error){
  if(uploadedAudio.length)await supabase.storage.from("studio-audio").remove(uploadedAudio);
  if(uploadedArtwork.length)await supabase.storage.from("studio-artwork").remove(uploadedArtwork);
  if(parentId&&!existingTrack)await supabase.from("studio_releases").delete().eq("id",parentId);
  toast(error.message||"Release could not be saved. Please correct the details and retry.");
 }finally{button.disabled=false;button.textContent=originalText;}
}
function resetReleaseEditor(){
 editingReleaseId=null;
 ["track-title","language","release-date","featured-artists","producers","songwriters","composers","label-name","isrc","upc","lyrics","description","audio-source-url"].forEach(id=>{const el=$("#"+id);if(el)el.value="";});
 ["audio-file","art-file"].forEach(id=>{const el=$("#"+id);if(el)el.value="";});
 $("#genre").value="";$("#explicit").value="";$("#release-type").value="Single";
 $("#allow-downloads").checked=true;$("#allow-downloads").disabled=false;
 $("#rights-check").checked=false;$("#metadata-check").checked=false;
 $("#multi-track-list").innerHTML="";
 $("#audio-title").textContent="Drop your audio files here · Required";
 $("#art-title").textContent="Upload your own cover artwork · Required";
 $("#save-draft").textContent="Save draft";$("#submit-release").textContent="Submit for review →";
 const del=$("#delete-current-draft");if(del){del.hidden=true;del.dataset.releaseId="";}
 showValidation("release-validation",[]);
}
$("#back-to-releases")?.addEventListener("click",()=>{editingReleaseId=null;showPage("releases");});
$("#start-fresh-release")?.addEventListener("click",()=>{
 if(editingReleaseId&&!window.confirm("Start a brand-new release? Your current unsaved form changes will be cleared. Any saved draft will remain in My Releases until you choose to delete it."))return;
 resetReleaseEditor();showPage("upload");toast("New release form ready. Your existing drafts have not been deleted.");
});
$("#delete-current-draft")?.addEventListener("click",()=>{
 const releaseId=$("#delete-current-draft").dataset.releaseId;
 if(!releaseId)return;
 void deleteDraftRelease(releaseId,$("#delete-current-draft"));
});
$("#submit-release").addEventListener("click",()=>submitRelease(false));$("#save-draft").addEventListener("click",()=>submitRelease(true));
let createSupabaseClient = null;
async function loadSupabaseLibrary(){
 if(createSupabaseClient)return;
 const sources=[
  "https://esm.sh/@supabase/supabase-js@2.117.2",
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.2/+esm",
  "https://esm.sh/@supabase/supabase-js@2"
 ];
 const failures=[];
 for(const source of sources){
  try{
   const module=await import(source);
   if(typeof module.createClient!=="function")throw new Error("The downloaded module did not expose createClient.");
   createSupabaseClient=module.createClient;
   return;
  }catch(error){failures.push(source+": "+(error?.message||String(error)));}
 }
 throw new Error("AfroVibe Studio could not load the Supabase browser SDK from its module CDNs. This is a library-download failure, not proof that your Supabase project or account is unavailable. Check whether your network, browser content blocker or DNS blocks esm.sh/jsDelivr, then retry. Details: "+failures.join(" | "));
}
async function boot(){
 addAuthUi();
 try{await loadSupabaseLibrary();supabase=createSupabaseClient(SUPABASE_URL,SUPABASE_ANON_KEY);}
 catch(e){toast(e.message||"Secure connection unavailable. Navigation is still available.");return;}
 supabase.auth.onAuthStateChange((_event,session)=>{currentUser=session?.user||null;$("#auth-action").textContent=currentUser?"Sign out":"Sign in";if(currentUser)queueMicrotask(()=>loadAccount().catch(e=>toast(e.message)));else{stopNotificationRealtime();currentArtist=null;releases=[];void renderArtistIdentity();renderAll()}});
 try{await loadAccount()}catch(e){toast(e.message||"Could not load your Studio account.")}
}
renderAll();$("#refresh-analytics")?.addEventListener("click",()=>loadAnalytics());boot().catch(e=>toast(e.message||"Studio could not start. Please refresh the page."));

/* Mobile pull-to-refresh: refresh the active Studio view without losing the current page. */
(()=>{
 let startY=0,lastY=0,armed=false,busy=false;
 const indicator=document.createElement("div");
 indicator.className="studio-pull-refresh";
 indicator.textContent="↓ Pull to refresh";
 indicator.setAttribute("role","status");
 document.body.appendChild(indicator);
 const excluded="input,textarea,select,button,a,[contenteditable=true]";
 document.addEventListener("touchstart",event=>{
  if(busy||event.touches.length!==1||window.scrollY>4||event.target.closest(excluded))return;
  startY=event.touches[0].clientY;lastY=startY;armed=true;
 },{passive:true});
 document.addEventListener("touchmove",event=>{
  if(!armed||busy||event.touches.length!==1)return;
  lastY=event.touches[0].clientY;
  const distance=Math.max(0,Math.min(90,lastY-startY));
  if(distance>8){indicator.classList.add("visible");indicator.textContent=distance>=72?"Release to refresh":"↓ Pull to refresh";}
 },{passive:true});
 document.addEventListener("touchend",async()=>{
  if(!armed)return;
  const shouldRefresh=lastY-startY>=72;
  armed=false;startY=0;lastY=0;
  if(!shouldRefresh||busy){indicator.classList.remove("visible");return;}
  busy=true;indicator.classList.add("visible","refreshing");indicator.textContent="Refreshing…";
  try{
   const active=document.querySelector(".page.active-page")?.id||"page-overview";
   if(active==="page-overview")await loadOverview();
   else if(active==="page-releases")await loadReleases();
   else if(active==="page-analytics")await loadAnalytics();
   else if(active==="page-boost"){populateBoostTracks();await loadBoostRequests();}
   else if(active==="page-upload"){if(!editingReleaseId)applyArtistDeviceMemory();}
   else if(active==="page-artist-profile")await renderArtistIdentity();
   indicator.textContent="Updated";
  }catch(error){indicator.textContent="Refresh failed";}
  finally{setTimeout(()=>{indicator.classList.remove("visible","refreshing");busy=false;},850);}
 },{passive:true});
})();
