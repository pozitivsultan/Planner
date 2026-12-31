import {idlePose} from './idle.js';
import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MMDLoader} from 'three/examples/jsm/loaders/MMDLoader.js';
import {unzipSync} from 'fflate';

// Preserve the painted face while adding soft coloured edge light to the silhouette.
function flat(map,opacity=1){
  if(map)map.anisotropy=4;
  const mat=new T.MeshBasicMaterial({map,side:T.DoubleSide,alphaTest:.42,opacity,transparent:opacity<1});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.edgeTint={value:new T.Color(document.documentElement.dataset.form==='earth'?0xffce81:0x81ffef)};
    shader.vertexShader='varying vec3 portraitNormal;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      #if defined(USE_SKINNING) || defined(USE_ENVMAP)
        portraitNormal=normalize(transformedNormal);
      #else
        portraitNormal=normalize(normalMatrix*normal);
      #endif
      #include <project_vertex>`);
    shader.fragmentShader='varying vec3 portraitNormal; uniform vec3 edgeTint;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 n=normalize(portraitNormal);
      float rim=pow(clamp(1.-abs(n.z),0.,1.),3.5);
      float light=smoothstep(-.55,.55,dot(n,normalize(vec3(-.72,.6,.35))));
      // Keep the painted skin tones and bring the dark fabrics out of flat grey.
      float value=dot(outgoingLight,vec3(.2126,.7152,.0722));
      float ink=1.-smoothstep(.06,.48,value);
      outgoingLight*=mix(vec3(.66,.73,.85),vec3(1.04,1.015,1.0),light);
      outgoingLight*=mix(vec3(1.),vec3(.65,.79,.96),ink);
      float glint=smoothstep(.86,1.,dot(n,normalize(vec3(-.25,.84,.42))));
      outgoingLight+=edgeTint*glint*.027*ink;
      outgoingLight+=edgeTint*rim*(.03+.30*light);
      #include <opaque_fragment>`);
  };
  return mat;
}
export function release(root){
  const textures=new Set();
  root.traverse(o=>{
    o.geometry?.dispose();o.skeleton?.dispose();
    if(o.material)for(const m of [].concat(o.material)){
      if(m.map)textures.add(m.map);m.dispose();
    }
  });
  for(const t of textures){t.image?.close?.();t.dispose()}
}
async function pmx(bytes){
  let total=0;
  const archive=unzipSync(bytes,{filter:f=>{
    if((total+=f.originalSize)>100*1024**2)throw Error('Слишком большой архив');
    return /\.(pmx|png|bmp|jpe?g)$/i.test(f.name);
  }});
  const files=new Map(),gb=new TextDecoder('gbk');
  for(const [name,buf] of Object.entries(archive)){
    const short=name.split(/[\\/]/).pop().toLowerCase();
    files.set(short,buf);
    if(/^[\x00-\xff]+$/.test(short))files.set(gb.decode(Uint8Array.from(name.split(/[\\/]/).pop(),c=>c.charCodeAt(0))).toLowerCase(),buf);
  }
  const main=Object.entries(archive).filter(([n])=>/\.pmx$/i.test(n)).sort((a,b)=>b[1].length-a[1].length)[0];
  if(!main)throw Error('В ZIP нет файла PMX. Для FBX выберите подготовленный GLB.');
  const loader=new MMDLoader(), data=loader._getParser().parsePmx(main[1].buffer,true);
  const maps=new Map();
  for(const m of data.materials){
    const i=m.textureIndex;
    if(i<0||maps.has(i)||!m.diffuse[3])continue;
    const file=files.get(data.textures[i].split(/[\\/]/).pop().toLowerCase());
    if(!file)continue;
    const bitmap=await createImageBitmap(new Blob([file]),{premultiplyAlpha:'none'});
    const tex=new T.Texture(bitmap);
    tex.colorSpace=T.SRGBColorSpace;tex.flipY=false;tex.wrapS=tex.wrapT=T.RepeatWrapping;
    tex.needsUpdate=true;maps.set(i,tex);
  }
  if(!maps.size)throw Error('Не найдены текстуры PMX');
  loader.meshBuilder.materialBuilder.build=()=>data.materials.map(m=>{
    const mat=flat(maps.get(m.textureIndex)||null,m.diffuse[3]);
    mat.visible=m.diffuse[3]>.01;
    if(!mat.map)mat.color.fromArray(m.diffuse);
    return mat;
  });
  const mesh=loader.meshBuilder.build(data,'');
  // Keep the facial targets used by the viewer within mobile GPU limits.
  const g=mesh.geometry;
  g.morphAttributes.position=g.morphAttributes.position.filter(a=>['まばたき','微笑','笑い','Blink'].includes(a.name));
  mesh.updateMorphTargets();
  return mesh;
}
export async function decode(file){
  const bytes=new Uint8Array(await file.arrayBuffer());
  if(bytes[0]===80&&bytes[1]===75)return pmx(bytes);
  if(new DataView(bytes.buffer).getUint32(0,true)!==0x46546c67)throw Error('Выберите GLB или ZIP с PMX');
  const manager=new T.LoadingManager();
  manager.setURLModifier(url=>{if(!url.startsWith('blob:')&&!url.startsWith('data:'))throw Error('Нужен GLB со встроенными текстурами');return url});
  const root=(await new GLTFLoader(manager).parseAsync(bytes.buffer,'')).scene;
  let meshes=0;
  root.traverse(o=>{
    if(!o.isMesh)return;
    meshes++;
    const old=o.material;o.material=flat(old.map);
    if(!old.map)o.material.color.copy(old.color);
    old.dispose();o.frustumCulled=false;
  });
  if(!meshes)throw Error('Нет геометрии');
  return root;
}
export async function validate(file){
  if(file.size>48*1024**2)throw Error('Файл больше 48 МБ');
  release(await decode(file));
}
export function display(canvas,root,react,full){
  let renderer;
  try{renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true})}
  catch{release(root);throw Error('3D требует WebGL. Оставлен портрет.')}
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.01,50);
  scene.add(root);root.updateMatrixWorld(true);
  const bounds=new T.Box3().setFromObject(root,true);
  const height=bounds.max.y-bounds.min.y;
  let yaw=0,down=null,stamp=-10000,last=-1,visible=true;
  const poses=[],faces=[],reduce=matchMedia('(prefers-reduced-motion: reduce)');
  root.traverse(o=>{
    if(o.isBone){
      const name=o.name,q=o.quaternion.clone();
      let twist=0;
      if(/^(Left[ _]arm|Right[ _]arm|[左右]腕)$/.test(name)){
        const end=o.children.find(c=>c.isBone&&/elbow|ひじ/i.test(c.name))||o.children[0];
        if(end){
          const d=end.getWorldPosition(new T.Vector3()).sub(o.getWorldPosition(new T.Vector3()));
          const axis=new T.Vector3(0,0,1).applyQuaternion(o.parent.getWorldQuaternion(new T.Quaternion()).invert());
          twist=-Math.sign(d.x)*(Math.atan2(Math.abs(d.x),-d.y)-.19);
          q.premultiply(new T.Quaternion().setFromAxisAngle(axis,twist));
          o.quaternion.copy(q);
        }
      }
      let kind;
      if(/^(Head|頭)$/i.test(name))kind='head';
      else if(/^(Neck|首)$/i.test(name))kind='neck';
      else if(/^(Chest|上半身[2２])$/i.test(name))kind='chest';
      else if(/^(Eye_[LR]|[左右]目)$/i.test(name))kind='eye';
      else if(/^Tail_0[2-9]_JNT/.test(name))kind='tail';
      else if(/^Ears坠[123]$/.test(name))kind='earring';
      else if(/^Lower擺_0_\d+$/.test(name))kind='cloth';
      else if(/^(侧Hair[12]_[LR]|Front长Hair[12]_[LR]|BackHair(One|Two)?1_[LR]|刘海1_L|呆Strand1|前髪.*1|後髪.*1|碎髮[0-9]+-1|[左右]側髪一[0-9]+-1)$/i.test(name))kind='hair';
      if(kind){
        // GLB and PMX bones need not have the same local orientation.
        const inv=o.getWorldQuaternion(new T.Quaternion()).invert();
        const axis=(x,y,z)=>new T.Vector3(x,y,z).applyQuaternion(inv);
        poses.push({o,q,kind,x:axis(1,0,0),y:axis(0,1,0),z:axis(0,0,1),
          phase:Number(name.match(/\d+/)?.[0]||0)*.62+(/[右]|_R/.test(name)?.5:0)});
      }
    }
    const dict=o.morphTargetDictionary;
    if(dict)faces.push({o,blink:dict['まばたき']??dict.Blink,smile:dict['微笑']??dict['笑い']});
  });
  const rig=new T.Group();rig.add(root);scene.add(rig);
  rig.scale.setScalar(2/height);
  root.position.y-=bounds.max.y-height*.5;
  root.position.x-=(bounds.min.x+bounds.max.x)*.5;
  camera.position.z=5;
  let elapsed=0,stopped=false,frame=0,quality=2.5,slowFrames=0;
  let resizePending=true;
  function resize(){resizePending=true;invalidate()}
  function fit(){
    const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
    const ratio=Math.min(devicePixelRatio,quality,1440/Math.max(w,h));
    if(renderer.getPixelRatio()!==ratio)renderer.setPixelRatio(ratio);
    if(canvas.width!==Math.floor(w*ratio)||canvas.height!==Math.floor(h*ratio))
      renderer.setSize(w,h,false);
    const bottom=canvas.parentElement.querySelector('.voice').offsetHeight+20;
    const top=56;
    // Keep the crown clear of the controls and a consistent chest-up crop.
    const size=full?h/Math.max(120,h-top-bottom):Math.max(.292,.223*h/w);
    camera.top=size;camera.bottom=-size;camera.right=size*w/h;camera.left=-camera.right;
    camera.position.y=full?(top-bottom)*size/h:1-size+size*.13;camera.updateProjectionMatrix();resizePending=false;
  }
  const ro=new ResizeObserver(resize);ro.observe(canvas);ro.observe(canvas.parentElement.querySelector('.voice'));
  const overlays=document.getElementById('sheet-root');
  const overlayObserver=new MutationObserver(visibility);
  if(overlays)overlayObserver.observe(overlays,{childList:true});
  const paused=()=>!visible||document.hidden||!!overlays?.childElementCount;
  function schedule(){
    if(!stopped&&!frame&&!paused())frame=requestAnimationFrame(paint);
  }
  function invalidate(){last=-1;schedule()}
  function visibility(){
    if(paused()){cancelAnimationFrame(frame);frame=0;}
    else invalidate();
  }
  const io=new IntersectionObserver(([e])=>{visible=e.isIntersecting;visibility()});
  io.observe(canvas);
  document.addEventListener('visibilitychange',visibility);
  reduce.addEventListener('change',invalidate);
  function paint(now){
    frame=0;
    if(stopped||paused())return;
    if(!reduce.matches)schedule();
    if(last>=0&&now-last<32)return;
    if(last>=0){
      const dt=now-last;
      elapsed+=Math.min(.16,dt/1000);
      slowFrames=dt>58?slowFrames+1:Math.max(0,slowFrames-1);
      if(slowFrames>=12&&quality>1.25){
        quality=Math.max(1.25,Math.min(devicePixelRatio,quality)*.78);
        resizePending=true;slowFrames=0;
      }
    }
    if(resizePending)fit();
    last=now;
    const t=reduce.matches?0:elapsed;
    const {breath,turn,dip,drift,blink,attention,tilt,smile,gazeX,gazeY,wind,nod}=idlePose(t,(now-stamp)/1000,reduce.matches);
    rig.rotation.y=yaw-(full?0:.24)+.019*drift;
    rig.position.x=full?0:camera.right*.31;
    for(const {o,q,kind,x,y,z,phase} of poses){
      o.quaternion.copy(q);
      switch(kind){
        case 'head':
          o.rotateOnAxis(y,(full?0:.155)+turn*.73+attention*.075);
          o.rotateOnAxis(x,dip*.76-.012*breath);o.rotateOnAxis(z,tilt);break;
        case 'neck':
          o.rotateOnAxis(x,dip*.24);o.rotateOnAxis(y,turn*.16);break;
        case 'eye':
          o.rotateOnAxis(y,gazeX);o.rotateOnAxis(x,gazeY);break;
        case 'chest':
          o.rotateOnAxis(x,.018*breath+.012*nod);
          o.rotateOnAxis(y,turn*.11+.013*drift);o.rotateOnAxis(z,.009*drift);break;
        case 'tail':o.rotateOnAxis(y,.057*Math.sin(t*1.32-phase));break;
        case 'earring':o.rotateOnAxis(z,.046*Math.sin(t*3.7-phase)+.06*nod-.2*tilt);break;
        case 'hair':
          o.rotateOnAxis(z,.018*Math.sin(1.81*t-phase)+.014*wind-.14*tilt);
          o.rotateOnAxis(x,-.17*dip+.013*Math.sin(t*1.38-phase));break;
        case 'cloth':o.rotateOnAxis(z,.015*Math.sin(t*1.35-phase));break;
      }
    }
    for(const {o,blink:lid,smile:mouth} of faces){
      if(lid!=null)o.morphTargetInfluences[lid]=blink;
      if(mouth!=null)o.morphTargetInfluences[mouth]=smile*(1-blink);
    }
    renderer.render(scene,camera);
  }
  canvas.onpointerdown=e=>{if(!e.isPrimary)return;down={x:e.clientX,y:e.clientY,yaw};canvas.setPointerCapture(e.pointerId)};
  canvas.onpointermove=e=>{if(!down||!e.isPrimary)return;yaw=down.yaw+(e.clientX-down.x)*.012;invalidate()};
  canvas.onpointercancel=()=>down=null;
  canvas.onpointerup=e=>{
    if(!down||!e.isPrimary)return;
    if(Math.hypot(e.clientX-down.x,e.clientY-down.y)<8)react(e);
    down=null;
  };
  canvas.onkeydown=e=>{
    if(['ArrowRight','ArrowLeft'].includes(e.key)){yaw+=e.key==='ArrowRight'?.25:-.25;invalidate();e.preventDefault()}
    if(['Enter',' '].includes(e.key)){e.preventDefault();react()}
  };
  resize();
  return {nod(){stamp=performance.now()},zoom(){full=!full;resize();return full},dispose(){
    stopped=true;overlayObserver.disconnect();
    document.removeEventListener('visibilitychange',visibility);
    reduce.removeEventListener('change',invalidate);
    cancelAnimationFrame(frame);io.disconnect();ro.disconnect();release(root);renderer.dispose();renderer.forceContextLoss();
  }};
}
