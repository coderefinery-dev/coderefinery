precision highp float;
/** @resolution */
uniform vec2 u_res;
/** @time */
uniform float u_time;
/** @mouse */
uniform vec2 u_mouse;
/**
 * @label Steel
 * @color
 * @default #0B0C0E
 */
uniform vec3 u_steel;
/**
 * @label Molten
 * @color
 * @default #FF6A1A
 */
uniform vec3 u_molten;
/**
 * @label Hot Core
 * @color
 * @default #FFB020
 */
uniform vec3 u_core;
/**
 * @label Speed
 * @default 0.12
 * @range 0, 1
 */
uniform float u_speed;
/**
 * @label Scale
 * @default 2.2
 * @range 0.5, 6
 */
uniform float u_scale;
/**
 * @label Heat
 * @default 0.9
 * @range 0, 2
 */
uniform float u_heat;
/**
 * @label Heat X
 * @default 0.9
 * @range -0.5, 1.5
 */
uniform float u_heatX;
/**
 * @label Heat Y
 * @default 0.95
 * @range -0.5, 1.5
 */
uniform float u_heatY;
/**
 * @label Heat Spread
 * @default 1
 * @range 0.2, 4
 */
uniform float u_spread;
/**
 * @label Forge (scroll 0 → 1)
 * @default 0
 * @range 0, 1
 */
uniform float u_form;
/**
 * @label Block X
 * @default 0.8
 * @range 0, 1
 */
uniform float u_blockX;
/**
 * @label Block Y
 * @default 0.55
 * @range 0, 1
 */
uniform float u_blockY;
/**
 * @label Block Width
 * @default 0.62
 * @range 0.1, 2
 */
uniform float u_blockW;
/**
 * @label Block Height
 * @default 0.62
 * @range 0.1, 1.2
 */
uniform float u_blockH;
/**
 * @label Light Angle
 * @default 45
 * @range 0, 360
 */
uniform float u_lightAz;
/**
 * @label Light Height
 * @default 40
 * @range -30, 90
 */
uniform float u_lightEl;
/**
 * @label Light Intensity
 * @default 1
 * @range 0, 3
 */
uniform float u_lightInt;
/**
 * @label Light Color
 * @color
 * @default #F2F4FF
 */
uniform vec3 u_lightCol;
/**
 * @label Spin
 * @default 35
 * @range -180, 180
 */
uniform float u_spin;
/**
 * @label Tilt
 * @default -24
 * @range -80, 80
 */
uniform float u_tilt;
/**
 * @label Auto Spin
 * @default 0
 * @range -1, 1
 */
uniform float u_autoSpin;
/**
 * @label Glow
 * @default 0.6
 * @range 0, 2
 */
uniform float u_glow;
/**
 * @label Glow Color
 * @color
 * @default #FF6A1A
 */
uniform vec3 u_glowCol;
/**
 * @label Damascus
 * @default 0.8
 * @range 0, 1
 */
uniform float u_dam;
/**
 * @label Damascus Layers
 * @default 14
 * @range 3, 40
 */
uniform float u_damLayers;
/**
 * @label Damascus Twist
 * @default 1
 * @range 0, 3
 */
uniform float u_damTwist;
/**
 * @label Grid Size
 * @default 32
 * @range 12, 96
 */
uniform float u_grid;
/**
 * @label Grid Warp
 * @default 18
 * @range 0, 60
 */
uniform float u_warp;
/**
 * @label Text Shade
 * @default 0.7
 * @range 0, 1
 */
uniform float u_shade;

float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float H(float n){return fract(sin(n*127.1+3.7)*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.0,a=0.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);
 for(int i=0;i<5;i++){v+=a*noise(p);p=m*p;a*=0.5;}return v;}
float fbm3(vec2 p){float v=0.0,a=0.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);
 for(int i=0;i<3;i++){v+=a*noise(p);p=m*p;a*=0.5;}return v;}
vec2 hash2(vec2 p){return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453);}
vec2 voro(vec2 p,float t){vec2 i=floor(p),f=fract(p);float d1=8.0,d2=8.0;
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(float(x),float(y));vec2 o=hash2(i+g);o=0.5+0.4*sin(t*0.6+6.2831*o);
  float d=length(g+o-f);if(d<d1){d2=d1;d1=d;}else if(d<d2){d2=d;}}
 return vec2(d1,d2);}
float field(vec2 p,float t,out vec2 w){
 vec2 q=vec2(fbm(p+vec2(0.0,t)),fbm(p+vec2(5.2,1.3)-t*0.7));
 vec2 r=vec2(fbm(p+3.5*q+vec2(1.7,9.2)+t*0.5),fbm(p+3.5*q+vec2(8.3,2.8)-t*0.4));
 w=r-0.5;
 return fbm(p+3.0*r);
}

float smin(float a,float b,float k){float h=clamp(0.5+0.5*(b-a)/k,0.0,1.0);return mix(b,a,h)-k*h*(1.0-h);}
float sdRBox(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.0))+min(max(q.x,max(q.y,q.z)),0.0)-r;}
mat3 rotX(float a){float c=cos(a),s=sin(a);return mat3(1,0,0,0,c,s,0,-s,c);}
mat3 rotY(float a){float c=cos(a),s=sin(a);return mat3(c,0,-s,0,1,0,s,0,c);}

float gF; float gT; mat3 gR; vec3 gB;

// blob i (fi = float(i)): k = how far it has travelled into the block (0 .. 1)
float blobK(float fi){float k=clamp(gF*1.6-fi*0.07,0.0,1.0);return k*k*(3.0-2.0*k);}
// blob i: centre (xyz) and radius (w), object space
vec4 blobAt(float fi,float k){
 vec3 s=vec3((H(fi)-0.5)*7.0,-2.4-H(fi+7.0)*1.6,(H(fi+3.0)-0.5)*2.5);
 vec3 tg=vec3((H(fi+11.0)-0.5)*gB.x*1.4,(H(fi+5.0)-0.5)*gB.y,(H(fi+9.0)-0.5)*gB.z);
 vec3 c=mix(s,tg,k)+vec3(sin(gT*1.3+fi*2.1),cos(gT*1.1+fi*1.7),sin(gT*0.9+fi))*0.15*(1.0-k);
 float r=mix(0.2,0.48,k)*smoothstep(0.0,0.12,gF-fi*0.008);
 return vec4(c,r);
}
float blobs(vec3 p){
 float d=1e5;
 for(int i=0;i<9;i++){
  float fi=float(i);
  float k=blobK(fi);
  vec4 b=blobAt(fi,k);
  d=smin(d,length(p-b.xyz)-b.w,0.3+0.35*k);
 }
 return d;
}
float scene(vec3 p){
 p=gR*p;
 float m=smoothstep(0.5,0.95,gF);
 // perf: at m = 1 the mix is the box alone and the ripple is 0; at m = 0 it is the blobs alone
 if(m>=1.0) return sdRBox(p,gB,0.07);
 float b=blobs(p);
 float rip=(noise(p.xy*3.0+vec2(gT,-gT))-0.5)*0.08*(1.0-m)*smoothstep(0.0,0.3,gF);
 if(m<=0.0) return b+rip;
 float bx=sdRBox(p,gB,0.07);
 return mix(b,bx,m)+rip;
}
vec3 nrm(vec3 p){vec2 e=vec2(0.0015,-0.0015);
 return normalize(e.xyy*scene(p+e.xyy)+e.yyx*scene(p+e.yyx)+e.yxy*scene(p+e.yxy)+e.xxx*scene(p+e.xxx));}

// ---- perf: conservative bounds of scene() along a whole ray (object space, rd unit, t >= 0)
// distance from c to the ray
float rayDist(vec3 ro,vec3 rd,vec3 c){vec3 v=c-ro;return length(v-rd*max(dot(v,rd),0.0));}
// lower bound of blobs() on the ray: each blob's distance is >= its distance to the ray, and smin is
// non-decreasing in both arguments, so the same smin chain over those bounds bounds the chain from below
float blobsLB(vec3 ro,vec3 rd){
 float d=1e5;
 for(int i=0;i<9;i++){
  float fi=float(i);
  float k=blobK(fi);
  vec4 b=blobAt(fi,k);
  d=smin(d,rayDist(ro,rd,b.xyz)-b.w,0.3+0.35*k);
 }
 return d;
}
// the ray misses the box of half size b (slab test); the rounded box lies inside it
bool boxMiss(vec3 ro,vec3 rd,vec3 b){
 vec3 sg=sign(rd);sg+=1.0-abs(sg);
 vec3 inv=1.0/(sg*max(abs(rd),1e-7));
 vec3 t1=(-b-ro)*inv,t2=(b-ro)*inv;
 vec3 tn=min(t1,t2),tf=max(t1,t2);
 float t0=max(max(tn.x,tn.y),max(tn.z,0.0));
 float t9=min(min(tf.x,tf.y),tf.z);
 return t0>t9;
}

// the block's colour at a surface point (the hit; and the closest approach on the anti-aliased silhouette)
vec3 shadeBlock(vec3 pos,vec3 rd,float T,float drain){
 vec3 nn=nrm(pos);
 vec3 pl=gR*pos;
 vec3 V=-rd;
 float az=radians(u_lightAz),el=radians(u_lightEl);
 vec3 Lk=normalize(vec3(-cos(az)*cos(el),sin(el),-sin(az)*cos(el)));
 float df=max(dot(nn,Lk),0.0);
 float sp=pow(max(dot(nn,normalize(Lk+V)),0.0),70.0);
 float fr=pow(1.0-max(dot(nn,V),0.0),4.0);
 vec3 r=reflect(rd,nn);
 vec3 env=mix(vec3(0.015,0.016,0.02),u_molten*0.45*(0.3+0.7*drain),smoothstep(0.0,-0.9,r.y));
 env+=vec3(0.5,0.52,0.56)*smoothstep(0.2,0.95,r.y)*0.55;
 float br=noise(vec2(pl.x*2.5,(pl.y+pl.z)*140.0));
 vec2 dw=vec2(fbm3(pl.xz*1.4+pl.y*0.8),fbm3(pl.zx*1.9-pl.y+7.3));
 float lc=dot(pl,vec3(0.35,1.0,0.55))+(dw.x-0.5)*1.6*u_damTwist+sin(pl.x*2.6+dw.y*4.0)*0.18*u_damTwist+sin(length(pl.xz*vec2(1.0,1.6))*5.0)*0.12*u_damTwist;
 float band=0.5+0.5*sin(lc*u_damLayers*1.4);
 float fine=0.5+0.5*sin(lc*u_damLayers*4.3+dw.y*3.0);
 float dam=mix(band,band*0.8+fine*0.2,0.5);
 dam=smoothstep(0.15,0.85,dam);
 float dk=mix(1.0,mix(0.45,1.35,dam),u_dam);
 br=mix(br,0.5,u_dam*0.6);
 vec3 steel=dk*vec3(0.12,0.124,0.135)*(0.5+0.9*df*u_lightInt*u_lightCol)*(0.85+0.3*br)+env*(0.45+0.55*fr)+u_lightCol*sp*u_lightInt*(0.6+0.4*br)*mix(1.0,0.4+0.9*dam,u_dam);
 steel=mix(steel,steel*vec3(0.92,0.95,1.05),u_dam*(1.0-dam)*0.6);
 float cn=fbm3(pl.xy*2.6+pl.z+vec2(gT*0.4,-gT*0.3));
 float cracks=smoothstep(0.42,0.62,cn);
 float glow=T*mix(1.0,cracks,smoothstep(0.35,0.85,u_form));
 vec3 emis=mix(u_molten,u_core,clamp(cn*1.3*T,0.0,1.0))*(0.75+0.5*fr);
 vec3 crustC=mix(steel,vec3(0.05,0.03,0.025)+env*0.3,T*0.8);
 vec3 obj=mix(crustC,emis,clamp(glow,0.0,1.0));
 float edge=pow(1.0-max(dot(nn,V),0.0),2.0);
 obj+=u_molten*edge*T*0.4;
 obj+=u_glowCol*pow(edge,1.5)*u_glow*0.35;
 return obj;
}

void main(){
 vec2 px=vec2(gl_FragCoord.x,u_res.y-gl_FragCoord.y);
 vec2 uv=px/u_res;
 float s=min(u_res.x,u_res.y);
 vec2 p=px/s*u_scale;
 float t=u_time*u_speed;
 gF=u_form; gT=u_time*0.6;
 gR=rotX(radians(u_tilt))*rotY(radians(u_spin)+u_time*u_autoSpin);
 gB=vec3(1.2*u_blockW/0.62,0.42,0.62);
 float drain=1.0-0.85*smoothstep(0.25,0.9,u_form);

 // the block first: a hit covers the lake completely (perf: the lake is not computed under it)
 vec3 halo=vec3(0.0);
 vec3 rim=vec3(0.0);
 float cover=0.0;
 if(u_form>0.005){
  vec2 bc=vec2(u_blockX,u_blockY)*u_res;
  float unit=u_blockH*u_res.y/2.2;
  vec2 q=(px-bc)/unit; q.y=-q.y;
  if(length(q)<5.5){
   vec3 ro=vec3(0.0,0.0,-7.0);
   vec3 rd=normalize(vec3(q,7.0));
   float T=1.0-smoothstep(0.6,1.0,u_form);
   vec3 gc=mix(u_glowCol,u_molten,T);
   float ga=max(max(abs(gc.r),abs(gc.g)),abs(gc.b))*abs(0.25*u_glow+0.6*T)*smoothstep(0.0,0.15,u_form);
   float gk=mix(5.0,3.0,u_glow*0.5);
   // perf: farther than `reach` from the scene the halo adds < 1/1020 per channel and no hit is possible
   // (+0.04: the ripple's amplitude, +0.01: margin)
   float reach=(gk>0.0?log(max(ga*1020.0,1.0))/gk:1e9)+0.05;
   vec3 ro2=gR*ro,rd2=gR*rd;
   float m=smoothstep(0.5,0.95,gF);
   bool near=(m<1.0&&blobsLB(ro2,rd2)<=reach)||(m>0.0&&!boxMiss(ro2,rd2,gB+reach));
   if(near){
    float tt=0.0,mind=1e5,tmin=0.0;bool hit=false;
    for(int i=0;i<90;i++){
     float d=scene(ro+rd*tt);
     if(d<mind){mind=d;tmin=tt;}
     if(d<0.002){hit=true;break;}
     tt+=d*0.8;
     if(tt>14.0)break;
    }
    if(hit){
     gl_FragColor=vec4(shadeBlock(ro+rd*tt,rd,T,drain),1.0);
     return;
    }
    halo=gc*exp(-mind*gk)*(0.25*u_glow+0.6*T)*smoothstep(0.0,0.15,u_form);
    // silhouette anti-aliasing: a ray that passes within one pixel's footprint of the surface takes the block's
    // colour at its closest approach, in proportion (box filter of the edge, moved out by half a pixel)
    float fp=tmin/(unit*length(vec3(q,7.0)));
    if(mind<fp){
     cover=1.0-mind/fp;
     rim=shadeBlock(ro+rd*tmin,rd,T,drain);
    }
   }
  }
 }

 vec2 w;
 float h=field(p,t,w);
 vec2 w2;
 float e=1.5/s*u_scale;
 float hx=field(p+vec2(e,0.0),t,w2);
 float hy=field(p+vec2(0.0,e),t,w2);
 vec3 n=normalize(vec3((h-hx)*18.0,(h-hy)*18.0,1.0));
 vec3 L=normalize(vec3(-0.4,-0.6,0.7));
 float diff=max(dot(n,L),0.0);
 float spec=pow(max(dot(reflect(-L,n),vec3(0,0,1)),0.0),28.0);
 vec2 vp=p*1.6+w*1.8+vec2(0.0,-t*0.6);
 vec2 vd=voro(vp,t);
 float crack=1.0-smoothstep(0.0,0.10+0.08*h,vd.y-vd.x);
 float crackCore=1.0-smoothstep(0.0,0.035,vd.y-vd.x);
 float river=smoothstep(0.58,0.72,h);
 float crust=smoothstep(0.0,0.45,vd.x)*(1.0-river);
 vec2 hc=vec2(u_heatX,u_heatY);
 vec2 mo=u_mouse/u_res;mo.y=1.0-mo.y;
 float zone=exp(-pow(length((uv-hc)*vec2(u_res.x/u_res.y*0.8,1.0)),2.0)*2.6/(u_spread*u_spread));
 zone+=0.35*exp(-pow(length((uv-mo)*vec2(u_res.x/u_res.y,1.0)),2.0)*30.0);
 float pulse=0.75+0.25*sin(t*3.0+h*12.0);
 float heat=clamp((max(crack*pulse,river)*0.9+crackCore*0.6)*(0.04+zone*1.2)*u_heat*drain*(1.0-0.92*u_shade*(1.0-smoothstep(0.2,0.78,uv.x))),0.0,1.0);
 vec3 metal=u_steel+vec3(0.05,0.052,0.058)*diff+vec3(0.16,0.165,0.18)*spec*0.6;
 metal*=0.75+0.35*crust;
 metal+=u_molten*0.05*(1.0-crust)*zone*drain;
 vec3 hot=mix(u_molten*0.55,u_core,smoothstep(0.4,1.0,heat));
 vec3 col=mix(metal,hot*(0.6+0.6*diff)+u_core*spec*0.5,heat);
 col+=u_core*crackCore*heat*0.3;
 col+=u_molten*0.06*exp(-(vd.y-vd.x)*6.0)*(0.3+zone)*drain;
 vec2 g=(px+w*u_warp*2.0)/u_grid;
 vec2 gf=abs(fract(g)-0.5);
 float line=1.0-smoothstep(0.0,0.035,min(gf.x,gf.y));
 vec2 gd=abs(fract(g+0.5)-0.5);
 float node=1.0-smoothstep(0.0,0.09,length(gd));
 float gridA=line*0.05+node*0.12;
 col+=mix(vec3(0.55,0.57,0.62),u_molten,clamp(zone*1.4,0.0,1.0))*gridA*(0.4+0.8*diff+heat*1.5);
 float textMask=(1.0-smoothstep(0.1,0.62,uv.x))*smoothstep(0.08,0.25,uv.y);
 col*=1.0-u_shade*0.55*textMask;
 col*=1.0-u_shade*0.35*(1.0-smoothstep(0.0,0.18,uv.y));

 col+=halo;
 col=mix(col,rim,cover);
 gl_FragColor=vec4(col,1.0);
}
