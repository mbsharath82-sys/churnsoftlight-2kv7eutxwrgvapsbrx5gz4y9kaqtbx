/* Shaders. Four small passes:
   shape   rounded blocks fused into relief            (only when layout changes)
   height  relief + gel + letters -> one height field  (every active frame)
   light   soft shadows, occlusion, focus at 1x        (every active frame)
   shade   the material itself, at device resolution   (every active frame)      */
(function () {
  const C = (window.Churnaut = window.Churnaut || {});
  const HEAD = `#version 300 es
precision highp float;precision highp sampler2D;
`;
  const VERT = HEAD + `in vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;

  const SDF = `
float box(vec2 p,vec2 b,float r){r=min(r,min(b.x,b.y));vec2 q=abs(p)-b+r;return min(max(q.x,q.y),0.)+length(max(q,0.))-r;}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*h*k*(1./6.);}
vec2 rot(vec2 p,float a){float c=cos(a),s=sin(a);return vec2(p.x*c+p.y*s,-p.x*s+p.y*c);}
`;

  const SHAPE = HEAD + `
#define N 36
uniform vec4 uA[N],uB[N],uC[N];uniform int uN;uniform float uS,uGlow;out vec4 o;
${SDF}
void main(){
  vec2 p=gl_FragCoord.xy/uS;vec3 h=vec3(0.);float acc=1e5;
  for(int i=0;i<N;i++){ if(i>=uN)break;
    vec4 a=uA[i],b=uB[i],c=uC[i];
    vec2 lp=rot(p-a.xy,b.y);float d=box(lp,a.zw,b.x);
    acc=c.y>0.?smin(acc,d,c.y):min(acc,d);
    if(c.z>.5){
      float e=min(b.w,b.x+2.),x=clamp((3.-acc)/(e+3.),0.,1.); // shoulder never wider than the corner radius: no creases
      float t=(1.-pow(1.-x,2.4))*smoothstep(0.,.36,x);         // small concave foot, convex shoulder
      vec2 n=min(abs(lp)/a.zw,1.);n*=n;
      float amt=abs(c.w),lit=step(c.w,-.001);
      float v=uGlow>.5?lit*smoothstep(1.5,-2.5,acc):b.z*t*(1.-amt+amt*(1.-n.x)*(1.-n.y));            // broad dome across the whole block
      if(c.x<.5)h.r+=v;else if(c.x<1.5)h.g+=v;else h.b+=v;
      acc=1e5;
    }
  }
  o=vec4(h,1.);
}`;

  const BLUR = HEAD + `
uniform sampler2D uT;uniform vec2 uD;uniform vec2 uR;out vec4 o;
void main(){vec2 u=gl_FragCoord.xy/uR;vec4 s=texture(uT,u)*.1964;
 s+=(texture(uT,u+uD*1.411)+texture(uT,u-uD*1.411))*.2969;
 s+=(texture(uT,u+uD*3.294)+texture(uT,u-uD*3.294))*.0945;
 s+=(texture(uT,u+uD*5.176)+texture(uT,u-uD*5.176))*.0104;o=s;}`;

  const COMMON = `
uniform vec2 uRes;uniform vec4 uSlab;uniform vec3 uSlabR; // slab: x,y,w,h ; radius, rim, thickness
uniform vec4 uCard,uCardB,uCardT;                          // centre, half ; radius, rot, thickness, shrink ; plane z, gx, gy, on
${SDF}
float slabSd(vec2 p){return box(p-uSlab.xy-uSlab.zw*.5,uSlab.zw*.5,uSlabR.x);}
float slabH(vec2 p){float sd=slabSd(p),d=clamp(-sd/uSlabR.y,0.,1.);return mix(-uSlabR.z*1.12,-uSlabR.z*(1.-sqrt(max(0.,1.-(1.-d)*(1.-d)))),step(sd,0.));}
float cardSd(vec2 p){ // as the material closes over it, the hard rectangle is worn to a pebble
  if(uCardT.w<.5)return 1e4;float k=uCardB.w;vec2 b=uCard.zw-k;if(min(b.x,b.y)<1.)return 1e4;
  vec2 q=rot(p-uCard.xy,uCardB.y);float w=min(k*.16,16.);
  return box(q,b,uCardB.x+k*1.5)+w*(sin(q.x*.021+1.3)*cos(q.y*.017+.4)+.5*sin(q.x*.043-q.y*.037));}
`;

  const HEIGHT = HEAD + `
uniform sampler2D uSim,uShape,uI0,uI1,uI2,uStampT;uniform float uS;uniform vec3 uGrid; // gw,gh,cell
uniform vec4 uR0,uR1,uR2,uStampR;uniform vec3 uInkH;uniform float uStamp;out vec4 o;
${COMMON}
vec4 bic(vec2 p){
  vec2 c=p/uGrid.z,f=fract(c);c-=f;vec2 g=1.-f;
  vec2 w0=g*g*g/6.,w1=(4.-6.*f*f+3.*f*f*f)/6.,w3=f*f*f/6.,w2=1.-w0-w1-w3;
  vec2 a=w0+w1,b=w2+w3,p0=(c-.5+w1/a)/uGrid.xy,p1=(c+1.5+w3/b)/uGrid.xy;
  return (texture(uSim,vec2(p0.x,p0.y))*a.x+texture(uSim,vec2(p1.x,p0.y))*b.x)*a.y
        +(texture(uSim,vec2(p0.x,p1.y))*a.x+texture(uSim,vec2(p1.x,p1.y))*b.x)*b.y;
}
float tex(sampler2D t,vec4 r,vec2 q){vec2 u=(q-r.xy)/r.zw;return (u.x<0.||u.y<0.||u.x>1.||u.y>1.||r.z<1.)?0.:texture(t,u).r;}
float bev(float b){return smoothstep(.1,.86,b);}
void main(){
  vec2 p=gl_FragCoord.xy/uS;
  vec4 s=bic(p);float e=uGrid.z;
  vec2 g=vec2(bic(p+vec2(e,0.)).x-bic(p-vec2(e,0.)).x,bic(p+vec2(0.,e)).x-bic(p-vec2(0.,e)).x)/(2.*e);
  vec2 off=s.yz-g*15.;                       // skin is pulled toward the dent
  vec2 q=p-off;
  float sd=slabSd(p),d=clamp(-sd/uSlabR.y,0.,1.);
  float hs=slabH(p);
  float f=1.-smoothstep(0.,.52,s.w),t=max(0.,(s.w-.38)/.62);
  vec4 r=texture(uShape,q*uS/vec2(textureSize(uShape,0)));
  float edge=smoothstep(0.,.55,d);
  float h=s.x+r.r+r.g*f+r.b*t;
  h+=uInkH.x*bev(tex(uI0,uR0,q))+uInkH.y*f*bev(tex(uI1,uR1,q))+uInkH.z*t*bev(tex(uI2,uR2,q));
  h-=uStamp*smoothstep(.06,.94,tex(uStampT,uStampR,q))*smoothstep(.0,.5,1.-s.w);
  h=hs+h*edge;
  float cd=cardSd(p);
  if(cd<2.){vec2 c=p-uCard.xy;float z=uCardT.x+uCardT.y*c.x+uCardT.z*c.y+uCardB.z;float e=.8+uCardB.w*.10;h=mix(h,z,(1.-smoothstep(-e,min(e,2.),cd))*(1.-smoothstep(.45,.95,uCardB.w/min(uCard.z,uCard.w))));}
  o=vec4(h,off,s.w);
}`;

  const LIGHT = HEAD + `
uniform sampler2D uH,uBl;uniform vec2 uTR;uniform float uS;uniform vec3 uL;uniform float uSoft;out vec4 o;
float n(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){
  vec2 p=gl_FragCoord.xy/uS;vec2 k=uS/uTR;
  float h=texture(uH,p*k).x,hb=texture(uBl,p*k).x;
  vec3 l=uL-vec3(p,h);float dd=length(l.xy);vec2 dir=l.xy/max(dd,1.);float slope=l.z/max(dd,40.);
  float occ=0.,j=n(gl_FragCoord.xy);
  for(int i=0;i<16;i++){
    float s=1.5+pow((float(i)+j)/16.,1.7)*min(120.,dd);
    float hh=texture(uH,(p+dir*s)*k).x;
    occ=max(occ,(hh-h-s*slope)/(uSoft+s*.2));
  }
  float sh=1.-smoothstep(0.,1.,occ);
  float ao=clamp(1.-(hb-h)/20.,.35,1.);
  float e=10.;
  float lap=(texture(uBl,(p+vec2(e,0.))*k).x+texture(uBl,(p-vec2(e,0.))*k).x+texture(uBl,(p+vec2(0.,e))*k).x+texture(uBl,(p-vec2(0.,e))*k).x-4.*hb);
  o=vec4(sh,ao,clamp(lap*.10+.25,0.,1.),1.);
}`;

  const SHADE = (material) => HEAD + `
uniform sampler2D uH,uBl,uLi,uI0,uI1,uI2;uniform vec2 uTR;uniform float uS,uDpr,uTime;uniform vec3 uL;uniform float uReach;
uniform vec4 uR0,uR1,uR2;uniform vec3 uGround,uBody,uDeep,uTrans,uPale,uInk,uCardC,uAccent;uniform vec4 uM;uniform vec4 uHot;uniform sampler2D uStampT,uGl;uniform vec4 uStampR;uniform float uStampK;out vec4 o;
${COMMON}
struct S{vec2 p,q;float h,hb,sh,ao,focus,at,r,glow;vec3 N,Nb,L;vec2 l2;float ink;};
vec3 lin(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));}
vec3 srgb(vec3 c){c=max(c,0.);return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
float hash(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float ggx(float nh,float a){float a2=a*a;float d=nh*nh*(a2-1.)+1.;return a2/(3.14159*d*d);}
float tex(sampler2D t,vec4 r,vec2 q){vec2 u=(q-r.xy)/r.zw;return (u.x<0.||u.y<0.||u.x>1.||u.y>1.||r.z<1.)?0.:texture(t,u).r;}
vec3 shoulder(vec3 c){vec3 x=max(c-.72,0.);return min(c,.72)+.28*(1.-exp(-x/.28));}
${material}
vec2 gradSd(vec2 p){return vec2(slabSd(p+vec2(1.,0.))-slabSd(p-vec2(1.,0.)),slabSd(p+vec2(0.,1.))-slabSd(p-vec2(0.,1.)))*.5;}
void main(){
  vec2 p=vec2(gl_FragCoord.x,uRes.y*uDpr-gl_FragCoord.y)/uDpr;vec2 k=uS/uTR;
  vec4 H=texture(uH,p*k);S s;s.p=p;s.q=p-H.yz;s.h=H.x;s.r=H.w;
  vec2 u=vec2(1.,0.);
  vec2 g=vec2(texture(uH,(p+u.xy)*k).x-texture(uH,(p-u.xy)*k).x,texture(uH,(p+u.yx)*k).x-texture(uH,(p-u.yx)*k).x)*.5;
  vec2 v=vec2(7.,0.);
  vec2 gb=vec2(texture(uBl,(p+v.xy)*k).x-texture(uBl,(p-v.xy)*k).x,texture(uBl,(p+v.yx)*k).x-texture(uBl,(p-v.yx)*k).x)/14.;
  s.hb=texture(uBl,p*k).x;
  s.N=normalize(vec3(-g,1.));s.Nb=normalize(vec3(-gb,1.));
  vec3 l=uL-vec3(p,H.x);float d=length(l);s.L=l/d;s.l2=l.xy/max(length(l.xy),1.);
  s.at=1./(1.+pow(d/uReach,2.));
  vec4 li=texture(uLi,p*k);s.sh=li.r;s.ao=li.g;s.focus=(li.b-.25)*10.;
  float f=1.-smoothstep(.12,.5,s.r),t=smoothstep(.42,.86,s.r);
  s.ink=max(tex(uI0,uR0,s.q),max(tex(uI1,uR1,s.q)*f,tex(uI2,uR2,s.q)*t));
  vec3 gw=texture(uGl,s.q*k).rgb;s.glow=clamp(gw.r+gw.g*f+gw.b*t,0.,1.);
  float sd=slabSd(p);
  vec3 c=material(s);
  float cd=cardSd(p);
  if(cd<1.){ // the generic page: a hard matte plate, deliberately not part of the material
    float a=clamp(.5-cd*uDpr/(1.+uCardB.w*.12),0.,1.)*(1.-smoothstep(.45,.95,uCardB.w/min(uCard.z,uCard.w)));
    float nl=max(dot(normalize(vec3(-uCardT.yz,1.)),s.L),0.);
    vec3 w=uCardC*(.75+.34*s.at*nl*mix(.45,1.,s.sh));
    float lip=smoothstep(-2.2,-.2,cd);vec2 cn=vec2(cardSd(p+u.xy)-cardSd(p-u.xy),cardSd(p+u.yx)-cardSd(p-u.yx))*.5;
    w*=1.+lip*.35*dot(cn,s.l2);
    if(uStampK>.01){ // the die pushes light through the plate as it goes under
      float m=smoothstep(.12,.88,tex(uStampT,uStampR,p))*uStampK;
      w=mix(w,mix(uPale,uTrans,.35+.5*m)*(.5+.75*s.at),m);
    }
    c=mix(c,shoulder(w),a);
  }
  // Outside the slab: the desk. Exactly the page background, plus what the slab does to it.
  float a=clamp(.5-sd*uDpr,0.,1.);
  if(a<1.){
    float fade=smoothstep(uRes.y,uRes.y-26.,p.y)*smoothstep(0.,9.,p.y);
    vec2 sl=normalize(uL.xy-p+.01);
    float sdS=slabSd(p+sl*16.);
    float shd=(1.-smoothstep(-6.,30.,sdS))*.26;
    vec3 gr=uGround*(1.-shd*fade);
    gr+=uPale*.10*exp(-max(sd,0.)/12.)*fade*max(0.,.35-dot(sl,gradSd(p))*.8);
    c=mix(gr,c,a);
  }
  float dz=(hash(gl_FragCoord.xy+fract(uTime)*61.)-.5)/255.;
  o=vec4(srgb(c)+dz,1.);
}`;

  /* Opaline. Opalescent solids scatter cool light at the surface and pass warm
     light through where they are thin. Press it and it gets thinner, so a
     dent does not go dark: it fills with lamp light. uM = thickness, lambda, glow, grain */
  const OPAL = `
vec3 material(S s){
  float gr=(vn(s.p*uDpr*.62)-.5)+(vn(s.p*uDpr*.27+9.)-.5)*.8;
  vec3 N=normalize(s.N+vec3(gr,-gr*.7,0.)*uM.w);
  vec3 nd=vec3(dot(mix(N,s.Nb,.7),s.L),dot(mix(N,s.Nb,.48),s.L),dot(mix(N,s.Nb,.25),s.L));
  vec3 dif=max((nd+.22)/1.22,0.);
  float rim=slabH(s.p);                                       // the slab's own rounded edge
  float th=max(uM.x+mix(s.h,s.hb,.4)-rim,1.5);
  float t0=exp(-uM.x/uM.y),tr=clamp((exp(-th/uM.y)-t0)/(1.-t0)*uM.z,0.,.94); // zero at rest: warmth only where it is thinner
  float shade=mix(.42,1.,s.sh);
  vec3 body=mix(uDeep,uBody,clamp(s.ao*.8+dif.y*.3,0.,1.));
  body=mix(body,mix(uTrans,uPale,.30+.35*dif.y),s.glow*.94);
  vec3 c=body*((.465+.08*s.glow)*s.ao+.71*s.at*dif*shade);
  float lv=.66+.44*s.at;
  c=mix(c,mix(uPale,uTrans,smoothstep(.05,1.,tr)*.92)*lv*(.70+.30*s.sh)*(.92+.30*tr+clamp(s.focus,-.5,1.)*.10),1.-exp(-2.1*tr*tr-1.1*tr));
  float away=max(0.,-dot(s.N.xy,s.l2));                       // lamp light leaving the far side
  float inner=smoothstep(uSlabR.y*.3,uSlabR.y*1.3,-slabSd(s.p));
  float aw=clamp(pow(away,1.6)*1.45*uHot.x*mix(.10,1.,inner),0.,.85);
  c=mix(c,mix(uPale*.95,uTrans,smoothstep(.10,.55,aw))*lv*(.6+.4*s.ao),aw);
  vec3 V=vec3(0.,0.,1.),Hh=normalize(s.L+V);float nh=max(dot(N,Hh),0.);
  float nl=max(dot(N,s.L),0.);
  float sp=ggx(nh,.40)*.022+ggx(nh,.20)*.0045;
  float fr=pow(1.-max(N.z,0.),3.);
  float lit=max(0.,dot(s.N.xy,s.l2));
  c+=vec3(1.,.985,.95)*(sp*nl+fr*.35*nl+pow(lit,1.6)*.30*mix(.4,1.,inner))*s.sh*(.3+s.at);
  vec3 ink=uInk*(.45+.75*s.at*dif.y*shade)+vec3(1.,.97,.92)*(ggx(nh,.30)*.006+fr*.42)*nl*s.sh;
  ink+=uTrans*away*.16*s.at;
  return shoulder(mix(c,ink,s.ink));
}`;

  C.optics = { VERT, SHAPE, BLUR, HEIGHT, LIGHT, SHADE, materials: { opal: OPAL } };
})();
