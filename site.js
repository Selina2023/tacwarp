const $ = selector => document.querySelector(selector);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const recording = $('#recording');
const motion = $('#motion');
if(matchMedia('(max-width: 620px)').matches) recording.poster='media/optics-small.webp?v=press12';
let playOptics=!reduced, opticsVisible=false;
function syncOptics() {
  motion.textContent=recording.paused?'Play':'Pause';
  motion.setAttribute('aria-label',motion.textContent+' recording');
}
recording.addEventListener('play',syncOptics);
recording.addEventListener('pause',syncOptics);
const overview = $('#overview');
function updateRecording(){
  if(opticsVisible && playOptics && !document.hidden && !overview.open) recording.play().catch(syncOptics);
  else recording.pause();
}
motion.onclick=()=>{
  playOptics=recording.paused;
  updateRecording();
};
new IntersectionObserver(([entry])=>{
  opticsVisible=entry.isIntersecting;
  updateRecording();
}).observe(recording);
document.addEventListener('visibilitychange',updateRecording);
overview.addEventListener('toggle',updateRecording);
overview.addEventListener('close',updateRecording);
const film = $('#overview-film');
$('#watch-overview').onclick = event => {
  event.preventDefault();
  overview.showModal();

  film.play().catch(() => {});
};
$('#dismiss').onclick = () => overview.close();
overview.onclose = () => {
  film.pause();

  schedule();
};
overview.addEventListener('click', event => {
  if (event.target === overview) overview.close();
});

let errors = true;
$('#compare').onclick = () => {
  errors = !errors;
  $('#before-img').src = errors ? 'media/error-contact.webp' : 'media/contact.webp';
  $('#after-img').src = errors ? 'media/error-warped.webp' : 'media/warped.webp';
  $('#before-img').alt = errors ? 'Absolute pixel error before warping' : 'Contact image';
  $('#after-img').alt = errors ? 'Absolute pixel error after warping' : 'Reconstructed reference';
  const [before, after] = document.querySelectorAll('.real-comparison figcaption span');
  before.textContent = errors ? 'Before warp · 26.8' : 'Contact image';
  after.textContent = errors ? 'After warp · 5.6' : 'Reconstructed reference';
  $('#key').hidden = !errors;
  $('#compare').textContent = errors ? 'View images' : 'View errors';
};

const clamp = (value, low, high) => Math.max(low, Math.min(high,value));
function readImage(path) {
  const image = new Image();
  image.src = path;
  return image.decode().then(() => image);
}
// The talk's illustrative registration is sampled every three pixels in a
// 320 x 240 coordinate system. Interpolate it once for the working canvas.
const vectors = new Int8Array(Uint8Array.from(atob(registration), value => value.charCodeAt(0)).buffer);
function vector(x, y) {
  const u = clamp(x / 3, 0, 105.9999), v = clamp(y / 3, 0, 78.9999);
  const i = (Math.floor(v) * 107 + Math.floor(u)) * 2;
  const fx = u % 1, fy = v % 1;
  const channel = k => ((vectors[k]*(1-fx) + vectors[k+2]*fx)*(1-fy)
    + (vectors[k+214]*(1-fx) + vectors[k+216]*fx)*fy) / 10;
  return {x:channel(i), y:channel(i+1)};
}

// Each diagram has one clock. Visibility changes never restart a story.
function ramp(t,start,end){
  const x=clamp((t-start)/(end-start),0,1);
  return x*x*(3-2*x);
}
function story(id,starts,duration,draw,ending=null) {
  const root=$(id);
  const label=root.dataset.label;
  const stages=[...root.querySelectorAll('.stages button')];
  const captions=[...root.querySelectorAll('.stage-copy p')];
  const filmClock=root.querySelector('#actor-film');
  // A single media clock keeps the two hand recordings and the selector in sync.
  let filmLoading=false;
  // Some static hosts ignore range requests. Use a seekable local copy for the
  // short actor clip so selecting a step works even on a simple file server.
  async function loadFilm(){
    if(filmLoading || filmClock.src) return;
    filmLoading=true;
    try {
      const response=await fetch(filmClock.dataset.src);
      if(!response.ok) throw Error('Missing rollout');
      filmClock.src=URL.createObjectURL(await response.blob());
    }catch{
      filmClock.src=filmClock.dataset.src;
    }
    filmClock.currentTime=Math.min(time,duration-.05);
    filmLoading=false;
    sync();
  }
  if(filmClock) filmClock.addEventListener('ended',()=>{if(running) jump(13.48,true)});
  const layers=[...root.querySelectorAll('[data-in]')];
  const timeline=root.querySelector('input');
  const run=root.querySelector('.run');
  // The example clip takes over the last six seconds of the scrubber.
  // Reduced motion stops on the static arrows and dense field.
  const tail=ending?.video;
  const tailStart=ending?.start ?? Infinity;
  let time=reduced?(ending?.still ?? duration):0, running=!reduced, visible=false, prev=null, raf, stage=-1;
  function paint(){
    const n=starts.filter(t=>t<=time).length-1;
    if (stage!==n) {
      stage=n;
      stages.forEach((el,i)=>el.setAttribute('aria-pressed',String(n===i)));
      captions.forEach((el,i)=>el.setAttribute('aria-hidden',String(n!==i)));
      root.dataset.stage=String(n);
    }
    layers.forEach(layer=>{
      const at=Number(layer.dataset.in);
      const alpha=(at===0 ? 1 : ramp(time,at,at+.85))*
        (layer.dataset.out ? 1-ramp(time,Number(layer.dataset.out)-.8,Number(layer.dataset.out)) : 1);
      const base=Number(layer.dataset.base || 0);
      layer.style.opacity=base+(1-base)*alpha;
    });
    if (draw) draw(root,time,n);
    timeline.value=Math.round(time/duration*1000);
    timeline.style.setProperty("--progress",time/duration*100+"%");
    timeline.setAttribute('aria-valuetext',Math.round(time)+' of '+duration+' seconds');
  }
  function playTail(){
    tail.play().catch(error=>{
      // A pause or restart can interrupt play while the clip is buffering.
      if(error.name!=='AbortError' && time>=tailStart && running) jump(ending.still,false);
    });
  }
  function tick(now){
    if(filmClock){
      time=filmClock.currentTime;
    } else if(tail && time>=tailStart && !tail.paused){
      time=tailStart+tail.currentTime;
    } else if(prev!==null) {
      const before=time;
      time=Math.min(duration,time+Math.min(150,now-prev)/1000);
      if(before<tailStart && time>=tailStart){
        time=tailStart;
        tail.currentTime=0;
        playTail();
      }
    }
    prev=now;
    paint();
    if(time>=duration && !filmClock && (!tail || tail.paused)){running=false;sync()}
    else raf=requestAnimationFrame(tick);
  }
  function sync(){
    cancelAnimationFrame(raf);
    prev=null;
    run.textContent=running?'Pause':time>=duration?'Replay':'Play';
    root.querySelector('.restart').style.visibility=time>=duration?'hidden':'visible';
    run.setAttribute('aria-label',run.textContent+' '+label);
    run.dataset.state=run.textContent.toLowerCase();
    run.title=run.textContent;
    root.querySelector('.restart').title='Restart';
    const active=running && visible && !document.hidden && !overview.open;
    if(tail){
      if(!active || time<tailStart) tail.pause();
      else if(tail.paused) playTail();
    }
    if(filmClock){
      if(!filmClock.src){
        if(visible) loadFilm();
        return;
      }
      if(!active) filmClock.pause();
      else filmClock.play().catch(error=>{
        if(error.name!=='AbortError' && running){running=false;sync()}
      });
    }
    if(active) raf=requestAnimationFrame(tick);
  }
  function jump(t,go){
    if(filmClock?.src) filmClock.currentTime=Math.min(t,duration-.05);
    if(tail) tail.currentTime=Math.max(0,Math.min(t-tailStart,duration-tailStart-.04));
    time=t;running=go;paint();sync();
  }
  // Stage selectors expose the completed step immediately. The hand demo plays from that step.
  stages.forEach((button,i)=>button.onclick=()=>{
    if(filmClock) jump([1.8,6.8,14.4][i],!reduced);
    else jump((starts[i+1]??duration)-1.15,false);
  });
  run.onclick=()=>{
    if(time===duration) jump(0,true);
    else {running=!running;sync()}
  };
  root.querySelector('.restart').onclick=()=>jump(0,true);
  timeline.oninput=()=>jump(timeline.valueAsNumber*duration/1000,false);
  // The selector may remain visible below a partially scrolled diagram.
  // Keep a user-started replay running as long as the controls are in view.
  const watch=stages.length?root:root.querySelector('canvas');
  const threshold=stages.length ? .25 : .58;
  new IntersectionObserver(([entry])=>{
    visible=entry.intersectionRatio>=threshold;
    sync();
  },{threshold:[0,threshold]}).observe(watch);
  document.addEventListener('visibilitychange',sync);
  overview.addEventListener('toggle',sync);
  overview.addEventListener('close',sync);

  paint();sync();
}
story('#training',[0,8.4,16.5],23.5,(root,t)=>{
  root.querySelector('#recovered-area').setAttribute('r',186*ramp(t,10.6,14.6));
});
// Independent examples show parallel practice and real deployment.
const practice=$('#practice'), realPractice=$('#practice-real'), practiceButton=$('#twins button');
let practiceInView=false, wantsPractice=!reduced;
function showPracticeState(){
  practiceButton.textContent=practice.paused?'Play':'Pause';
  practiceButton.setAttribute('aria-label',practiceButton.textContent+' rotation examples');
}
function syncPractice(){
  for(const clip of [practice,realPractice]){
    if(practiceInView && wantsPractice && !document.hidden && !overview.open) clip.play().catch(showPracticeState);
    else clip.pause();
  }
}
practice.addEventListener('play',showPracticeState);
practice.addEventListener('pause',showPracticeState);
practiceButton.onclick=()=>{wantsPractice=practice.paused;syncPractice()};
new IntersectionObserver(([entry])=>{
  practiceInView=entry.isIntersecting;
  syncPractice();
},{threshold:0}).observe($("#twins"));
document.addEventListener('visibilitychange',syncPractice);
overview.addEventListener('toggle',syncPractice);
overview.addEventListener('close',syncPractice);

const replayDetail=$('#pose-detail');
replayDetail.addEventListener('toggle',()=>{
  const clip=replayDetail.querySelector('video');
  if(!replayDetail.open) clip.pause();
  else if(!reduced) clip.play().catch(()=>{ /* Native playback controls remain available. */ });
});

story('#bridge',[0,8,14,20.3],27,(root,t)=>{
  // The shared target moves into the real branch while the two inputs stay anchored.
  const lift=ramp(t,8,9.43);
  root.querySelector('#target-grid').setAttribute('transform',
    'translate(1082 '+(238-112*lift)+') scale('+(1-.23*lift)+')');
  root.querySelector('#target-link').setAttribute('d','M874 132L'+(962+83*lift)+' '+(208-76*lift));
  root.querySelector('.return-path').style.strokeDashoffset=1-ramp(t,22,23.8);
});
story('#handoff',[0,4.35,12.15],26,(root,t)=>{
  const mix=ramp(t,12.15,13.65);
  const lever=root.querySelector('#lever');
  const angle=Math.atan2(66,69)*(1-2*mix);
  const radius=Math.hypot(69,66);
  lever.setAttribute('d','M624 240L'+(624-radius*Math.cos(angle))+' '+(240+radius*Math.sin(angle)));
  root.querySelector('.real-lane').style.opacity=.28+.72*mix;
  root.querySelector('.sim-lane').style.opacity=1-.72*mix;
  root.querySelector('#lock-policy').style.opacity=ramp(t,12.15,12.8);
  root.querySelector('.actor-state').textContent=t<13?'Training':'Deployed';
  root.querySelector('.actor-view span').textContent=t<13?'Simulation':'Real hand';
  root.querySelector('.actor-view').style.opacity=1-.36*(ramp(t,12.7,13)-ramp(t,13,13.3));
  root.querySelector('.action-film svg').style.opacity=ramp(t,5,6.2);
});
// Compute the output once. The timeline only reveals completed samples.
function reconstruct(image) {
  const result = document.createElement('canvas');
  const width = result.width = 960;
  const height = result.height = 720;
  const c = result.getContext('2d');
  c.drawImage(image,0,0,width,height);
  const source = c.getImageData(0,0,width,height).data;
  const output = c.createImageData(width,height);
  for (let y=0; y<height; y++) {
    for (let x=0; x<width; x++) {
      const f = vector(x/3,y/3);
      const u = x+3*f.x, v = y+3*f.y;
      if (u<0 || v<0 || u>=width-1 || v>=height-1) continue;
      const i = 4*(Math.floor(v)*width + Math.floor(u));
      const j = 4*(y*width + x);
      const dx = u%1, dy = v%1;
      for (let channel=0; channel<3; channel++) {
        const top = i+channel, bottom = top+width*4;
        output.data[j+channel] =
          (1-dy)*((1-dx)*source[top]+dx*source[top+4])
          + dy*((1-dx)*source[bottom]+dx*source[bottom+4]);
      }
      output.data[j+3] = 255;
    }
  }
  c.putImageData(output,0,0);
  return {result,pixels:output.data};
}

const target = $('#reference');
const views = [target, $('#contact')].map(canvas => canvas.getContext('2d'));
const slider = $('#amount');
const play = $('#play');
const steps = document.querySelectorAll('[data-time]');
const text = [
  'For reference pixel p, the predicted flow F(p) gives the corresponding point q = p + F(p) in the contact image.',
  'Sample the brightness at q. If q falls between pixels, blend the four neighboring values.',
  'Copy the sampled brightness to p on the reference grid.',
  'Repeat for every p. Toggle the original reference to see how closely the reconstructed markers line up.'
];
const landmark = {x:152,y:165.5};
let images, selection = {...landmark};
const narrow=matchMedia('(max-width:620px)');
const magnification=()=>narrow.matches ? 5.3 : 3.15;
let scale = magnification();
let sampledPixels;
let origin = {...selection};
let fieldVisible = false;
let playing = !reduced;
let progress = reduced ? 1 : 0;
let inView = false;
let previous = null;
let request;
let step = -1;
const duration = 14500;
const blue = '#83efff', orange = '#ff7638';
function project(p) {
  return { x:360 + (p.x-origin.x)*scale*2.25, y:270 + (p.y-origin.y)*scale*2.25 };
}
function smooth(a,b) {
  const t=clamp((progress-a)/(b-a),0,1);
  return t*t*(3-2*t);
}
function point(c,p,ink,letter,other) {
  c.save();
  const factor=narrow.matches ? 1.65 : 1;
  c.translate(p.x,p.y);
  c.scale(factor,factor);
  c.translate(-p.x,-p.y);
  c.lineWidth=9;
  c.strokeStyle='#0b1532';
  c.beginPath();
  c.arc(p.x,p.y,13,0,Math.PI*2);
  c.stroke();
  c.strokeStyle=ink;
  c.lineWidth=5;
  c.stroke();
  // Choose the open quadrant, keeping the displacement arrow unobstructed.
  const left = p.x>720-75*factor || (p.x>75*factor && other && other.x>p.x);
  const down = p.y<65*factor || (p.y<540-65*factor && other && other.y<p.y);
  const x=left ? p.x-59 : p.x+19;
  const y=down ? p.y+20 : p.y-58;
  c.fillStyle='#101d38';
  c.beginPath();
  c.roundRect(x,y,40,42,9);
  c.fill();
  c.font='italic bold 34px Georgia';
  c.fillStyle=ink;
  c.fillText(letter,x+10,y+29);
  c.restore();
}
function arrow(c,p,dx,dy,ink,weight) {
  const length = Math.hypot(dx,dy);
  if (length<3) return;
  c.save();
  c.translate(p.x,p.y);
  c.rotate(Math.atan2(dy,dx));
  const head = Math.min(length*.43,weight*3);
  c.fillStyle=ink;
  c.beginPath();
  c.moveTo(0,-weight/2);
  c.lineTo(length-head,-weight/2);
  c.lineTo(length-head,-head*.62);
  c.lineTo(length,0);
  c.lineTo(length-head,head*.62);
  c.lineTo(length-head,weight/2);
  c.lineTo(0,weight/2);
  c.fill();
  c.restore();
}
// Use the same registration for the marker, the two flow views and the lookup.
// The talk's color wheel puts leftward motion at red and downward at violet.
function flowHue(v) {
  return (Math.atan2(v.y,v.x)*180/Math.PI+180)%360;
}
function denseField() {
  const map=document.createElement('canvas');
  const w=map.width=320, h=map.height=240;
  const c=map.getContext('2d'), pixels=c.createImageData(w,h);
  let peak=0;
  for (let i=0;i<vectors.length;i+=2) peak=Math.max(peak,Math.hypot(vectors[i],vectors[i+1])/10);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const f=vector(x,y), hue=flowHue(f)/60;
    const brightness=255*Math.hypot(f.x,f.y)/peak;
    const idx=4*(y*w+x);
    for(let k=0;k<3;k++){
      const d=(hue+6-2*k)%6;
      pixels.data[idx+k]=brightness*clamp(2-Math.min(d,6-d),0,1);
    }
    pixels.data[idx+3]=255;
  }
  c.putImageData(pixels,0,0);
  return map;
}
function initFlowStories(frames){
  const root=$('#change'), c=root.querySelector('canvas').getContext('2d');
  const headings=root.querySelectorAll('figcaption span'), caption=root.querySelector('.motion-caption');
  const field=denseField(), f=vector(landmark.x,landmark.y);
  const tail=root.querySelector('video');
  // Clip interpolated from the two exposures using local marker tracking.
  // The close-up resolves the cross more precisely than the coarse field.
  const measured={x:-7.002,y:8.133};
  const hueShift=(flowHue(f)-25+540)%360-180;
  const labels=[
    ['Reference','Before contact','Both views start at rest. Watch the blue marker on the right.'],
    ['Reference','During contact','The marker moves with the skin. The blue ring marks where it started.'],
    ['Reference','Contact','The trace becomes a flow vector on the reference image.'],
    ['Flow vectors','Contact','Each arrow starts on the reference grid. Longer arrows mean larger shifts.'],
    ['Flow vectors','Dense flow','Color shows direction. Brighter regions indicate larger shifts.'],
    ['Fingertip recording','Predicted flow','Watch how the flow changes as the object moves against the fingertip.']
  ];
  const grid=[];
  for(let j=-9;j<=4;j++) for(let i=-8;i<=9;i++){
    if(!i && !j)continue;
    const x=landmark.x+i*18, y=landmark.y+j*18;
    const v=vector(x,y), magnitude=Math.hypot(v.x,v.y);
    if (magnitude<1.25 || x<6 || x>314 || y<7 || y>233)continue;
    grid.push({x,y,v,at:7.65+Math.hypot(i,j)*.235,color:'hsl('+flowHue(v)+' 100% 61%)'});
  }
  function ring(x,y,r,ink,opacity){
    c.save();
    c.globalAlpha*=opacity;
    c.beginPath();c.arc(x,y,r,0,2*Math.PI);
    c.strokeStyle='#101b32';c.lineWidth=10;c.stroke();
    c.strokeStyle=ink;c.lineWidth=5.5;c.stroke();
    c.restore();
  }
  let last=-1;
  story('#change',[0,3.5,6.1,8.4,12.3,16.3],23,(el,t,n)=>{
    if(last!==n){
      last=n;
      headings[0].textContent=labels[n][0];
      headings[1].textContent=labels[n][1];
      caption.textContent=labels[n][2];
    }
    const film=ramp(t,15.95,17);
    tail.style.opacity=film;
    if(film===1 && c.canvas.dataset.ready==='true')return;
    const zoom=ramp(t,1.25,3.25)*(1-ramp(t,7.7,10.55));
    const scale=2.25*(1+6.2*zoom);
    const x=landmark.x*2.25+(414-landmark.x*2.25)*zoom;
    const y=landmark.y*2.25+(183.6-landmark.y*2.25)*zoom;
    const ox=x-landmark.x*scale,oy=y-landmark.y*scale;
    const reach=ramp(t,3.55,6.05), reveal=ramp(t,7.4,9.95);
    const dense=ramp(t,11.7,13.35);
    const focus=ramp(t,.15,.9)*(1-ramp(t,7.4,9.1));
    const radius=21-8*ramp(t,3.1,3.6);
    const dx=measured.x+(f.x-measured.x)*reveal;
    const dy=measured.y+(f.y-measured.y)*reveal;
    function panel(left,img){
      c.save();c.translate(left,0);
      c.beginPath();c.rect(0,0,720,540);c.clip();
      c.drawImage(img,ox,oy,320*scale,240*scale);
    }
    panel(0,images[0]);
    c.fillStyle='rgba(6,12,26,'+(.89*reveal)+')';c.fillRect(0,0,720,540);
    for(const item of grid){
      const extend=ramp(t,item.at,item.at+.88);
      if(!extend)continue;
      const at={x:ox+item.x*scale,y:oy+item.y*scale};
      // A uniform display scale makes the small arrows legible at full view.
      const length=scale*extend*(1+.76*reveal);
      arrow(c,at,item.v.x*length,item.v.y*length,item.color,6.4);
    }
    const length=scale*reach*(1+.76*reveal);
    const color='hsl('+(25+hueShift*ramp(t,7.15,8.25))+' 100% 61%)';
    // Keep the trace at the same coordinates as it joins the reference grid.
    c.save();
    c.globalAlpha=ramp(t,6.3,7.05);
    arrow(c,{x,y},dx*length,dy*length,color,8.5-2.1*reveal);
    c.restore();
    ring(x,y,radius,blue,focus);
    c.restore();
    panel(768,images[reach===1?1:0]);
    if(reach>0 && reach<1){
      const index=Math.round(63*reach);
      c.drawImage(frames,index%8*256,Math.floor(index/8)*192,256,192,0,0,720,540);
    }
    // One tracked point leaves a persistent origin and a growing trace.
    const trace=focus*(1-ramp(t,7,7.85));
    const vx=scale*measured.x*reach,vy=scale*measured.y*reach;
    const turn=ramp(t,5.95,6.5);
    c.save();
    c.globalAlpha=trace;
    c.lineCap='round';
    for(const [width,ink] of [[11,'#182039'],[6,orange]]){
      c.beginPath();c.moveTo(x,y);c.lineTo(x+vx,y+vy);
      c.strokeStyle=ink;c.lineWidth=width;c.stroke();
    }
    c.globalAlpha*=turn;
    arrow(c,{x,y},vx,vy,orange,9);
    c.restore();
    ring(x,y,radius,blue,trace);
    ring(x+vx,y+vy,radius,orange,focus*ramp(reach,.02,.2)*(1-.72*turn));
    c.globalAlpha=dense;
    c.drawImage(field,0,0,720,540);
    c.restore();
    c.canvas.dataset.ready=String(dense===1);
  },{video:tail,start:17,still:15});

}

function flow(c) {
  c.fillStyle='rgba(7,20,47,.58)';
  c.fillRect(0,0,720,540);
  for (let y=10; y<240; y+=13) {
    for (let x=10; x<320; x+=13) {
      const start=project({x,y});
      if (start.x < -80 || start.y < -80 || start.x > 800 || start.y > 620) continue;
      const v=vector(x,y);
      const hue=flowHue(v);
      arrow(c,start,v.x*scale*2.25,v.y*scale*2.25,'hsl('+hue+' 100% 69%)',scale>1 ? 5 : 3);
    }
  }
}
function drawImage(c,image) {
  const topLeft=project({x:0,y:0});
  c.drawImage(image,topLeft.x,topLeft.y,720*scale,540*scale);
}
const leftName=$('#left-name'), chip=$('#sample-dot'), originalButton=$('#original');
let showOriginal=false;
originalButton.onclick=()=>{
  showOriginal=!showOriginal;
  render();
};
function render() {
  if(!images) return;
  const [ref,contact]=views;
  const idx=4*(Math.round(selection.y*3)*960+Math.round(selection.x*3));
  const intensity=sampledPixels[idx];
  const f=vector(selection.x,selection.y);
  const p=project(selection), q=project({x:selection.x+f.x,y:selection.y+f.y});
  const next=progress<.27?0:progress<.48?1:progress<.73?2:3;
  if (progress<.96) showOriginal=false;
  originalButton.disabled=progress<.96;
  originalButton.textContent=showOriginal?'Reconstruction':'Original';
  const writing=progress>=.665 && !showOriginal;
  if(leftName.dataset.reconstructed!==String(writing)){
    leftName.dataset.reconstructed=String(writing);
    leftName.innerHTML=writing?'Reconstruction <i>Î</i><sub>ref</sub>':'Reference <i>I</i><sub>ref</sub>';
  }
  ref.fillStyle='#e5ebf4';
  ref.fillRect(0,0,720,540);
  ref.globalAlpha=showOriginal ? 1 : 1-.78*smooth(.37,.5);
  drawImage(ref,images[0]);
  ref.globalAlpha=1;
  drawImage(contact,images[1]);
  if (writing){
    ref.save();
    ref.beginPath();
    ref.arc(p.x,p.y,16+900*smooth(.72,.96),0,Math.PI*2);
    ref.clip();
    drawImage(ref,images[2]);
    ref.restore();
  }
  if(fieldVisible) flow(ref);
  const reach=smooth(.055,.23);
  ref.globalAlpha=1-.89*smooth(.42,.58);
  arrow(ref,p,(q.x-p.x)*reach,(q.y-p.y)*reach,orange,narrow.matches?10:7);
  ref.globalAlpha=1;
  point(ref,p,blue,'p',q);
  if(progress>.18){
    contact.save();
    contact.globalAlpha=smooth(.18,.27);
    contact.strokeStyle=blue;
    contact.lineWidth=3;
    contact.setLineDash([6,5]);
    contact.beginPath();
    contact.arc(p.x,p.y,11,0,Math.PI*2);
    contact.stroke();
    contact.setLineDash([]);
    arrow(contact,p,(q.x-p.x)*smooth(.18,.29),(q.y-p.y)*smooth(.18,.29),orange,narrow.matches?8:5);
    contact.globalAlpha=smooth(.245,.315);
    point(contact,q,orange,'q',p);
    contact.restore();
  }
  // A single intensity travels between fixed images, never the marker field.
  chip.hidden=progress<.325 || progress>.755;
  if(!chip.hidden){
    const a=views[0].canvas,b=views[1].canvas;
    const u=smooth(.49,.665);
    const x0=b.offsetLeft+q.x*b.clientWidth/720,y0=b.offsetTop+q.y*b.clientHeight/540;
    const x1=a.offsetLeft+p.x*a.clientWidth/720,y1=a.offsetTop+p.y*a.clientHeight/540;
    const size=smooth(.325,.395)*(1-smooth(.65,.735));
    chip.style.transform='translate('+(x0+(x1-x0)*u)+'px,'+(y0+(y1-y0)*u-Math.sin(Math.PI*u)*a.clientHeight*.15)+'px) translate(-50%,-50%) scale('+size+')';
    chip.style.background='rgb('+[intensity,intensity,intensity]+')';
    chip.style.borderColor=u>.94?blue:orange;
  }
  if(next!==step) {
    step=next;
    $('#caption').textContent=text[step];
    steps.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===step)));
  }
  slider.value=String(Math.round(progress*1000));
  slider.style.setProperty("--progress",progress*100+"%");
  slider.setAttribute('aria-valuetext',Math.round(progress*100)+' percent');
}
new ResizeObserver(()=>render()).observe($('.views'));
function tick(now) {
  if (previous!==null) progress=Math.min(1,progress+Math.min(100,now-previous)/duration);
  previous=now;
  render();
  if (progress===1) {
    playing=false;
    schedule();
  } else request=requestAnimationFrame(tick);
}
function schedule() {
  cancelAnimationFrame(request);
  previous=null;
  play.setAttribute('aria-label',playing?'Pause lookup':progress===1?'Replay lookup':'Play lookup');
  play.classList.toggle('paused',!playing);
  if (images && playing && inView && !document.hidden && !overview.open) request=requestAnimationFrame(tick);
}
function seek(value) {
  playing=false;
  progress=value;
  render();
  schedule();
}
play.onclick=()=>{
  if (progress===1) progress=0;
  playing=!playing;
  schedule();
};
slider.oninput=()=>seek(slider.valueAsNumber/1000);
steps.forEach(button=>button.onclick=()=>seek(Number(button.dataset.time)));
$('.lookup-link').onclick=()=>{
  selection={...landmark};
  scale=magnification();
  recenter();
  fieldVisible=showOriginal=false;
  $('#arrows').textContent='Show flow';
  $('#zoom').textContent='Full view';
  progress=0;
  playing=!reduced;
  render();
  schedule();
};
function recenter() {
  const halfX=160/scale, halfY=120/scale;
  origin={x:clamp(selection.x,halfX,320-halfX),y:clamp(selection.y,halfY,240-halfY)};
}
$('#zoom').onclick=()=>{
  scale=scale===1 ? magnification() : 1;
  recenter();
  $('#zoom').textContent=scale===1 ? 'Magnify' : 'Full view';
  render();
};
$('#arrows').onclick=()=>{
  fieldVisible=!fieldVisible;
  $('#arrows').textContent=fieldVisible?'Hide flow':'Show flow';
  render();
};
function choose(x,y) {
  selection={x:Math.round(clamp(x,12,308)*3)/3,y:Math.round(clamp(y,12,228)*3)/3};
  if (progress < .32) progress=.32;
  render();
}
function locate(event) {
  const box=target.getBoundingClientRect();
  const x=origin.x+((event.clientX-box.left)/box.width-.5)*320/scale;
  const y=origin.y+((event.clientY-box.top)/box.height-.5)*240/scale;
  const margin=scale===1 ? 13 : 9+11/scale;
  choose(clamp(x,origin.x-160/scale+margin,origin.x+160/scale-margin),
         clamp(y,origin.y-120/scale+margin,origin.y+120/scale-margin));
}
target.onpointerdown=event=>{
  target.setPointerCapture(event.pointerId);
  locate(event);
};
target.onpointermove=event=>{
  if (target.hasPointerCapture(event.pointerId)) locate(event);
};
target.onkeydown=event=>{
  const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
  if (!delta) return;
  event.preventDefault();
  const speed=event.shiftKey ? 10 : 1;
  choose(selection.x+speed*delta[0],selection.y+speed*delta[1]);
  if (Math.abs(selection.x-origin.x)>149/scale-9 || Math.abs(selection.y-origin.y)>109/scale-9) {
    recenter();
    render();
  }
};
narrow.addEventListener('change',()=>{
  if (scale!==1) scale=magnification();
  recenter();
  render();
});
new IntersectionObserver(([entry])=>{
  inView=entry.intersectionRatio>=.5;
  schedule();
},{threshold:[0,.5]}).observe($('.views'));
document.addEventListener('visibilitychange',schedule);
overview.addEventListener('toggle',schedule);
const markerFrames=readImage('media/marker-press.webp').catch(()=>null);
Promise.all(['reference','contact'].map(k=>readImage('media/'+k+'.webp'))).then(([ref,contact])=>{
  const {result,pixels}=reconstruct(contact);
  sampledPixels=pixels;
  images=[ref,contact,result];
  markerFrames.then(frames=>{
    if(frames) initFlowStories(frames);
    else {
      $('#change .motion-caption').textContent='The marker animation could not load. Reload to retry.';
      $('#change .story-controls').hidden=true;
    }
  });
  render();
  schedule();
}).catch(()=>{
  $('#caption').textContent='The image pair could not load. Reload this page to retry.';
  play.disabled=true;
});

if (location.hash==='#overview') overview.showModal();

const scoreButtons = document.querySelectorAll('#estimation .score-tools button');
for(const button of scoreButtons){
  button.addEventListener('click',()=>{
    for(const option of scoreButtons){
      const active = option === button;
      option.setAttribute('aria-pressed', String(active));
      document.getElementById(option.getAttribute('aria-controls')).hidden = !active;
    }
  });
}

// The wide diagrams stay intact on phones. Let readers enlarge and pan them without
// changing the stage or scrolling the whole page sideways.
for (const diagram of document.querySelectorAll('#model, #sim-model')){
  const frame=document.createElement('div');
  frame.className='diagram-frame';
  frame.id=diagram.id+'-frame';
  diagram.before(frame);
  frame.append(diagram);
  const toggle=document.createElement('button');
  toggle.type='button';
  toggle.className='enlarge';
  toggle.setAttribute('aria-controls',frame.id);
  toggle.setAttribute('aria-pressed','false');
  toggle.textContent='Enlarge diagram';
  toggle.onclick=()=>{
    const large=frame.classList.toggle('large');
    toggle.setAttribute('aria-pressed',String(large));
    toggle.textContent=large?'Fit diagram':'Enlarge diagram';
    frame.scrollLeft=0;
    frame.tabIndex=large?0:-1;
  };
  frame.after(toggle);
}
