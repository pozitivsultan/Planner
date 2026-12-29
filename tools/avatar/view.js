import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MMDLoader} from 'three/examples/jsm/loaders/MMDLoader.js';
import {unzipSync} from 'fflate';

// Preserve the painted face while adding soft coloured edge light to the silhouette.
function flat(map,opacity=1){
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
      float rim=pow(1.-abs(n.z),3.);
      float light=smoothstep(-.55,.55,dot(n,normalize(vec3(-.72,.6,.35))));
      outgoingLight*=mix(vec3(.69,.75,.86),vec3(1.09,1.04,1.02),light);
      outgoingLight+=edgeTint*rim*(.026+.23*light);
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
  let yaw=0,down=null,stamp=-10000,last=-100,frame,visible=true;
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
      if(/^(Head|頭|Chest|上半身2|上半身２|Tail_0[2-9]_JNT|侧Hair1_[LR]|Front长Hair1_[LR]|Lower擺_0_\d|前髪.*1|後髪.*1|碎髮[0-9]+-1|[左右]側髪一[0-9]+-1)$/i.test(name))
        poses.push({o,q,name});
    }
    const dict=o.morphTargetDictionary;
    if(dict)faces.push({o,blink:dict['まばたき']??dict.Blink,smile:dict['微笑']??dict['笑い']});
  });
  const rig=new T.Group();rig.add(root);scene.add(rig);
  rig.scale.setScalar(2/height);
  root.position.y-=bounds.max.y-height*.5;
  root.position.x-=(bounds.min.x+bounds.max.x)*.5;
  camera.position.z=5;
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
    renderer.setPixelRatio(Math.min(devicePixelRatio,2.1,1280/Math.max(w,h)));
    renderer.setSize(w,h,false);
    const bottom=canvas.parentElement.querySelector('.voice').offsetHeight+20;
    const top=56;
    // Keep the crown clear of the controls and a consistent chest-up crop.
    const size=full?h/Math.max(120,h-top-bottom):Math.max(.292,.223*h/w);
    camera.top=size;camera.bottom=-size;camera.right=size*w/h;camera.left=-camera.right;
    camera.position.y=full?(top-bottom)*size/h:1-size+size*.13;camera.updateProjectionMatrix();last=-100;
  }
  const ro=new ResizeObserver(resize);ro.observe(canvas);ro.observe(canvas.parentElement.querySelector('.voice'));resize();
  const io=new IntersectionObserver(([e])=>visible=e.isIntersecting);io.observe(canvas);
  function paint(now){
    frame=requestAnimationFrame(paint);
    if(!visible||document.hidden||now-last<33||(reduce.matches&&last>=0))return;
    last=now;
    const t=reduce.matches?0:now/1000,s=(now-stamp)/1000;
    const nod=reduce.matches||s>=1.5?0:Math.sin(s*Math.PI/1.5)**2;
    rig.rotation.y=yaw-(full?0:.24)+.033*Math.sin(.82*t);
    rig.position.x=full?0:camera.right*.32;
    for(const {o,q,name} of poses){
      o.quaternion.copy(q);
      if(/Head|頭/.test(name)){o.rotateX(.035*Math.sin(t*1.65)+nod*.095);o.rotateY((full?0:.14)+.055*Math.sin(t*.75)-.1*nod);o.rotateZ(.035+.07*nod)}
      else if(/Chest|上半身/.test(name)){o.rotateX(.021*Math.sin(t*1.65));o.rotateY(.022*Math.sin(t))}
      else if(/Tail/.test(name))o.rotateY(.065*Math.sin(t*1.6-Number(name[6])*.6));
      else o.rotateZ(.028*Math.sin(t*1.9+o.id)+.025*nod);
    }
    for(const {o,blink,smile} of faces){
      if(blink!=null)o.morphTargetInfluences[blink]=Math.max(0,1-Math.abs(t%4.7-3.1)*9)*(1-nod);
      if(smile!=null)o.morphTargetInfluences[smile]=nod*.7;
    }
    renderer.render(scene,camera);
  }
  canvas.onpointerdown=e=>{if(!e.isPrimary)return;down={x:e.clientX,y:e.clientY,yaw};canvas.setPointerCapture(e.pointerId)};
  canvas.onpointermove=e=>{if(!down||!e.isPrimary)return;yaw=down.yaw+(e.clientX-down.x)*.012;last=-100};
  canvas.onpointercancel=()=>down=null;
  canvas.onpointerup=e=>{
    if(!down||!e.isPrimary)return;
    if(Math.hypot(e.clientX-down.x,e.clientY-down.y)<8)react(e);
    down=null;
  };
  canvas.onkeydown=e=>{
    if(['ArrowRight','ArrowLeft'].includes(e.key)){yaw+=e.key==='ArrowRight'?.25:-.25;last=-100;e.preventDefault()}
    if(['Enter',' '].includes(e.key)){e.preventDefault();react()}
  };
  paint(performance.now());
  return {nod(){stamp=performance.now()},zoom(){full=!full;resize();return full},dispose(){
    cancelAnimationFrame(frame);io.disconnect();ro.disconnect();release(root);renderer.dispose();renderer.forceContextLoss();
  }};
}
