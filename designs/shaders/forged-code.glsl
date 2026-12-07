precision highp float;
/** @resolution */
uniform vec2 u_res;
/** @time */
uniform float u_time;
/**
 * @label Steel
 * @color
 * @default #0B0C0E
 */
uniform vec3 u_steel;
/**
 * @label Heat
 * @color
 * @default #FF6A1A
 */
uniform vec3 u_heat;
/**
 * @label Code Density
 * @default 0.55
 * @range 0, 1
 */
uniform float u_density;
/**
 * @label Heat Strength
 * @default 0.8
 * @range 0, 2
 */
uniform float u_heatAmt;
/**
 * @label Line Height
 * @default 22
 * @range 10, 48
 */
uniform float u_line;

float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
 return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}

float codeMask(vec2 px){
 float ch=u_line*0.42;
 float row=floor(px.y/u_line);
 float fy=fract(px.y/u_line);
 float band=smoothstep(0.30,0.36,fy)*(1.0-smoothstep(0.58,0.64,fy));
 float blk=floor(row/7.0);
 float indent=floor(h1(row*1.7+3.0)*4.0)*2.0+floor(h1(blk)*3.0)*2.0;
 float len=indent+6.0+floor(h1(row*2.3)*58.0);
 if(h1(row*5.1)>u_density+0.25) return 0.0;
 float col=floor(px.x/ch);
 if(col<indent||col>len) return 0.0;
 float tok=floor((col+h1(row)*9.0)/5.0);
 float gap=step(0.82,fract((col+h1(row)*9.0)/5.0+h1(tok+row)*0.3));
 float cx=fract(px.x/ch);
 float glyph=smoothstep(0.05,0.15,cx)*(1.0-smoothstep(0.85,0.95,cx));
 return band*glyph*(1.0-gap)*(0.55+0.45*h1(tok*3.1+row));
}

void main(){
 vec2 px=vec2(gl_FragCoord.x,u_res.y-gl_FragCoord.y);
 vec2 uv=px/u_res;
 float brush=vn(vec2(px.x*0.004,px.y*0.9))*0.6+vn(vec2(px.x*0.012,px.y*2.3))*0.4;
 float grain=h2(px)*0.5;
 vec3 col=u_steel+vec3(0.018,0.019,0.022)*(brush*1.4+grain*0.4);
 float sheen=exp(-pow((uv.x-0.35+uv.y*0.25)*3.0,2.0));
 col+=vec3(0.035,0.037,0.042)*sheen*brush;
 float fade=smoothstep(0.15,0.75,uv.x);
 float c=codeMask(px);
 float edge=codeMask(px+vec2(0.0,-1.0));
 col+=vec3(0.11,0.115,0.13)*c*(0.25+0.75*fade);
 col-=vec3(0.03)*max(edge-c,0.0)*fade;
 vec2 hc=vec2(0.86,1.05);
 float d=length((uv-hc)*vec2(u_res.x/u_res.y,1.0));
 float heat=exp(-d*d*3.2)*u_heatAmt;
 col+=u_heat*heat*0.22;
 col+=u_heat*c*heat*0.9;
 float sy=fract(u_time*0.06);
 float sweep=exp(-pow((uv.y-sy)*u_res.y/3.0,2.0))*0.6+exp(-pow((uv.y-sy)*u_res.y/60.0,2.0))*0.15;
 col+=u_heat*sweep*0.08*fade+u_heat*sweep*c*0.6*fade;
 float vig=smoothstep(1.25,0.35,length((uv-vec2(0.55,0.45))*vec2(1.0,1.3)));
 col*=mix(0.75,1.0,vig);
 col*=mix(0.82,1.0,smoothstep(0.0,0.45,uv.x));
 gl_FragColor=vec4(col,1.0);
}