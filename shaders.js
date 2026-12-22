// Artwork is shaded in display space. All world coordinates arrive relative to a
// movable origin. Repeating noise domains use wrapped high parts on the CPU.
const common = `
uniform vec3 sun,lightDir,lightTint,skyTop,haze,ambient;
uniform vec2 screenSize,offset,cloudOffset;
uniform vec3 headlamp,beam;
uniform float beamPower;
uniform vec4 flash;
vec3 fireLight(vec3 p){
 if(flash.w<.01)return vec3(0.);
 float reach=max(.001,flash.w);
 vec3 d=(p-flash.xyz)/reach;
 return vec3(1.45,.53,.12)*1.84*step(.01,flash.w)/(1.+5.*dot(d,d));
}
vec3 landingLight(vec3 p){
 if(beamPower<.001)return vec3(0.);
 vec3 v=p-headlamp;float d=length(v);float facing=dot(v/max(1.,d),beam);
 float shape=smoothstep(.943,.991,facing)*(1.-smoothstep(36.,187.,d));
 return vec3(.61,.546,.43)*shape*beamPower;
}
uniform float daylight,dusk,rain,cover,clockTime,farLimit,detail,eyeY;
uniform sampler2D grainMap,skyMap;
uniform sampler2D groundDepth,hullDepth;
uniform mat4 groundMatrix,hullMatrix;
float sat(float a){return clamp(a,0.,1.);}
float rand(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
float noise2(vec2 uv){return texture2D(grainMap,uv/256.).r;}
vec2 m2(vec2 u){return mat2(.83,.55,-.55,.83)*u;}
float fbm(vec2 uv){
  if(detail<.2)return noise2(uv)*.63+noise2(m2(uv)*2.13)*.37;
  return noise2(uv)*.53+noise2(m2(uv)*2.13)*.27+noise2(uv*4.51)*.13+noise2(m2(uv)*9.8)*.07;
}
vec3 airColor(vec3 d){
 float sunwards=max(0.,dot(sun,d)),elev=sat(d.y);
 vec3 c=mix(haze,skyTop,pow(smoothstep(-.032,.69,elev),.53));
 c+=dusk*vec3(.17,-.093,-.14)*exp(-8.*elev)*(.28+.72*sunwards);
 c+=(vec3(.14,.13,.10)*daylight+vec3(.54,.22,.032)*dusk)*pow(sunwards,8.)*(1.-rain*.74);
 c+=vec3(.77,.46,.15)*pow(sunwards,85.)*(daylight*.53+dusk*.62)*(1.-rain*.8);
 return c;
}
float depthShade(sampler2D tex,mat4 matrix,vec3 p,float size,float bias){
 vec3 s=(matrix*vec4(p,1.)).xyz*.5+.5;
 float v=max(abs(s.x-.5),abs(s.y-.5));
 if(v>.498||s.z<0.||s.z>1.)return 1.;
 float lit=0.;
 for(int i=0;i<4;i++){
  float a=float(i)*1.5708+.4;
  lit+=step(s.z-bias,texture2D(tex,s.xy+size*vec2(cos(a),sin(a))).r);
 }
 return mix(.43+.1425*lit,1.,smoothstep(.41,.49,v));
}
uniform vec2 texel;
float terrainShade(vec3 p){
 if(texel.x<0.)return 1.;
 return depthShade(groundDepth,groundMatrix,p,texel.x,.00074);
}
float shadow(vec3 p){
 if(texel.y<0.)return 1.;
 return depthShade(hullDepth,hullMatrix,p,texel.y,.0016);
}
vec3 fogged(vec3 c,vec3 v){
 float dist=length(v);vec3 d=v/max(.001,dist);
 float h=exp(-max(0.,eyeY+v.y*.4)/5200.);
 float warm=pow(sat(dot(d,sun)),5.)*dusk;
 float fog=1.-exp(-dist*(.000082+rain*rain*.00059)*h*(1.+.38*warm));
 vec4 sky=texture2D(skyMap,gl_FragCoord.xy/screenSize);
 float b=clamp((2130.-eyeY)/max(.001,d.y),0.,1.e6);
 if(eyeY>2130.)b=max(0.,(3390.-eyeY)/min(-.001,d.y));
 float veil=smoothstep(b,b+1250.,dist)*sky.a; 
 vec3 base=mix(vec3(.328,.458,.625)*(.22+.78*daylight),airColor(d),sat(dist*.000034));
 base=mix(base,haze,.19+.35*warm);
 c=mix(c,base,fog);
 c=mix(c,sky.rgb,veil);
 return mix(c,sky.rgb,smoothstep(.64,1.,dist/farLimit));
}
`;
const quadVert = `varying vec2 st;
 void main(){st=uv;gl_Position=vec4(position.xy,1.,1.);}`;
const skyFrag =
  common +
  `
precision highp sampler3D;
uniform sampler3D vapor;
uniform mat3 viewAxes;
uniform vec2 viewScale;
uniform vec3 eye;
uniform int steps;
varying vec2 st;
float field(vec3 p){
 p.xz+=cloudOffset+vec2(8.4,3.5)*clockTime;
 vec3 q=p*vec3(.00039,.00081,.00039);
 float n=texture(vapor,q/64.).r*.56+texture(vapor,(q*2.0)/64.).r*.265+
 texture(vapor,(q*5.)/64.).r*.125+texture(vapor,(q*13.)/64.).r*.05;
 float h=(p.y-2130.)/1350.;
 return sat((n-.641+cover*.32-.29*pow(abs(h*2.-.87),2.))*8.)*smoothstep(0.,.14,h)*(1.-smoothstep(.76,1.,h));
}
void main(){
 vec3 d=normalize(viewAxes*vec3((st*2.-1.)*viewScale,-1.));
 vec3 c=airColor(d);
 float mu=dot(d,sun),luna=max(0.,-mu);
 float glow=(1.-rain*.9)*smoothstep(-.085,.035,sun.y);
 c+=vec3(1.,.88,.68)*smoothstep(.99968,.99991,mu)*glow;
 c+=vec3(.97,.7,.39)*pow(max(0.,mu),490.)*.52*glow;
 c+=vec3(.77,.89,1.)*(smoothstep(.99968,.99981,luna)+.21*pow(luna,162.))*(1.-daylight);
 vec2 star=(d.xz/(abs(d.y)+1.))*540.;
 float sparkle=step(.995,rand(floor(star)))*(1.-smoothstep(.02,.31,length(fract(star)-.5)));
 c+=sparkle*(1.-daylight)*smoothstep(.02,.45,d.y)*.82;
 float cosY=abs(d.y)<.0001?.0001:d.y;
 float t1=(2130.-eye.y)/cosY,t2=(3480.-eye.y)/cosY;
 float lo=max(0.,min(t1,t2)),hi=min(25600.,max(t1,t2));
 float trans=1.;vec3 sum=vec3(0.);
 if(hi>lo){
   int count=steps+int(clamp((hi-lo)/.56e3,0.,20.));float stride=(hi-lo)/float(count);
   float t=lo+stride*(.13+.74*texture2D(grainMap,gl_FragCoord.xy/256.).r);
   for(int i=0;i<56;i++){
     if(i>=count||trans<.014)break;
     vec3 p=eye+d*t;
     float den=field(p)* (1.-smoothstep(11700.,25600.,t));
     if(den>.003){
       float sh=field(p+lightDir*215.);
       float h=sat((p.y-2130.)/1290.);
       float edge=sat((den-sh)*.68+.41);
       float lit=sat(.01+.49*h+.72*edge-.29*sh);
       vec3 dark=mix(vec3(.056,.082,.15),vec3(.4,.47,.61),daylight);
       dark=mix(dark,vec3(.45,.355,.436),dusk*.8);
       vec3 bright=(vec3(.15,.19,.27)+vec3(.96,.92,.84)*daylight+vec3(.53,.26,.075)*dusk);
       vec3 cloud=mix(dark,bright,lit)*(1.-rain*.46);
       cloud+=vec3(.56,.24,.064)*glow*pow(max(0.,mu),12.)*(1.-sh);
       cloud+=lightTint*pow(sat(mu),15.)*(1.-sat(sh*1.25))*.24*(1.-rain);
       cloud*=.91+.09*smoothstep(.05,.77,h);
       cloud=mix(cloud,haze,smoothstep(5400.,42000.,t)*.54);
       float extinction=1.-exp(-stride*den*.0043);
       sum+=trans*extinction*cloud;trans*=1.-extinction;
     }
     t+=stride;
   }
 }
 c=c*trans+sum;
 c+=vec3(.56,.34,.18)*glow*pow(max(0.,mu),35.)*.37;
 gl_FragColor=vec4(c,1.-trans);
}`;
// Surface-space stamps are evaluated in the material. They follow the actual
// triangles at every terrain resolution without floating planes or z fighting.
// Each 16 m cell contains a short list, independent of the length of a flight.
const impactLayer = `
uniform sampler2D scarMap;
uniform float scarCount,scarTime;
vec3 stamped(vec3 color,vec3 pt,bool water,bool ground){
 if(scarCount<.5||distance(pt,cameraPosition)>5200.) return color;
 ivec2 cell=ivec2(floor(pt.xz/16.));
 int slot=((cell.x*173)^(cell.y*937))&4095;
 ivec2 base=ivec2((slot&63)*4,slot>>6);
 float charred=0.,debris=0.,foam=0.;
 for(int j=0;j<4;j++){
   vec4 m=texelFetch(scarMap,base+ivec2(j,0),0);
   if(m.w==0.)break;
   if(water!=(m.w<0.))continue;
   vec2 delta=(pt.xz-m.xz)/abs(m.w);
   float r=length(delta);
   if(r>1.)continue;
   if(water){
     float t=scarTime-m.y;
     float wave=r+.065*(noise2(delta*11.+t*.4)-.5);
     float ring=1.-smoothstep(.012,.078,abs(wave-(.11+.86*(1.-exp(-t*.45)))));
     float boil=(1.-smoothstep(.03,.52,wave))*noise2(delta*21.-t*.67);
     foam=max(foam,(ring+boil)*1.6*(1.-smoothstep(.3,9.,t)));
   }else{
     float dy=(pt.y-m.y)/m.w;
     if(!ground)r=length(vec3(delta,dy*.62));
     if(r>1.)continue;
     float grain=fbm(delta*8.2+vec2(2.,-4.)*dy);
     float grit=noise2(delta*45.);
     vec2 axis=delta/max(.001,r);
     float spokes=pow(noise2(axis*19.6),3.);
     float edge=r+(grain-.5)*.36+(grit-.5)*.135-spokes*.25;
     float ash=1.-smoothstep(.19,.83,edge);
     charred=max(charred,ash*(.92+.08*grit));
     float rim=(1.-smoothstep(.02,.12,abs(edge-.45)))*smoothstep(.35,.86,grit);
     float chips=smoothstep(.73,.97,grit)*smoothstep(.32,.6,r)*(1.-smoothstep(.6,.96,r));
     debris=max(debris,max(chips,rim));
   }
 }
 vec3 c=mix(color,vec3(.048,.041,.037)*(.45+.77*daylight)+color*.055,charred);
 c+=debris*vec3(.225,.175,.129)*(.28+.72*daylight);
 return mix(c,(ambient+.6*lightTint)*vec3(.88,.98,1.),sat(foam));
}`;
const groundVert = `
attribute vec4 biome;
varying vec3 point,norm;
varying vec4 info;
void main(){
 point=(modelMatrix*vec4(position,1.)).xyz;
 norm=normal;info=biome;
 gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
}`;
const groundFrag =
  common +
  impactLayer +
  `
varying vec3 point,norm;
varying vec4 info;
uniform sampler2D reflectionMap;
uniform mat4 reflected;
uniform float reflection,foaming;
uniform vec4 waveView[8];
vec3 sea(vec2 p,vec3 d,float depth,float dist){
 float speed=clockTime*1.43;
 vec2 w=p*.19;
 float small=1.-smoothstep(400.,7000.,dist);
 float h=noise2(w*vec2(.19,.67)+speed*.13)-.5;
 float h2=noise2(w*vec2(.28,1.91)-speed*.36)-.5;
 float fine=detail>.25?noise2(w*vec2(.81,5.4)+speed)-.5:0.;
 vec3 n=normalize(vec3(.051*(h+h2)*(.61+.56*small),1.,.11*(h+h2*.64+fine*.4)*(.68+.72*small)));
 if(dist<280.){
   vec2 chop=m2(p)*vec2(.92,1.87);
   vec2 ripple=vec2(noise2(chop+speed*.39),noise2(m2(chop)*1.48-speed*.6))-.5;
   n.xz+=ripple*(.037+.03*rain)*(1.-smoothstep(38.,280.,dist));
 }
 float wake=0.;
 if(foaming>.5&&dist<350.){
    for(int i=0;i<8;i++){
      vec4 q=waveView[i];
      vec2 delta=point.xz-q.xy;
      float sep=length(delta);
      float k=(1.-smoothstep(.08,1.5,q.z))*q.w*(1.-smoothstep(.1,.85+3.6*q.z,sep));
      n.xz+=delta/max(.03,sep)*sin(13.*sep-q.z*27.)*.126*k;
      wake+=k*(.5+.37*h2);
    }
 }
 n.xz*=1.+.59*rain;
 n=normalize(n);
 vec3 r=reflect(d,n);
 float fr=.105+.785*pow(1.-sat(-dot(n,d)),3.1);
 vec3 base=mix(vec3(.09,.475,.443),vec3(.025,.166,.217),smoothstep(2.,53.,depth));
 vec3 sky=airColor(r);
 if(reflection>.5){
   vec4 clip=reflected*vec4(point,1.);
   vec2 uv=clip.xy/clip.w*.5+.5+vec2(n.x,n.z)*(.48+.22*small);
   float ins=1.-smoothstep(.34,.49,max(abs(uv.y-.5),abs(uv.x-.5)));
   sky=mix(sky,texture2D(reflectionMap,uv).rgb,ins);
 }
 vec3 color=mix(base*(ambient*1.6+.32*lightTint),sky,fr);
 float glint=sat(dot(lightDir,r));
 color+=lightTint*(pow(glint,580.)*1.36+pow(glint,65.)*.29);
 float foam=sat((1.-smoothstep(.15,2.2,depth))*(.7+h2*.6)+wake);
 color+=.027*lightTint*small*pow(sat(dot(-d,lightDir)),4.);
 return mix(color,vec3(.9,.95,1.)*(ambient+.5*lightTint),foam);
}
void main(){
 vec3 path=point-cameraPosition;
 float dist=length(path);
 vec2 p=point.xz+offset;
 vec3 color;
 if(info.x<0.){
  if(reflection<-.5)discard;
  color=sea(p,normalize(path),-info.x,dist);
 }else{
  vec3 N=normalize(norm);
  float slope=1.-sat(N.y);
  vec2 t=p+vec2(.37,.72)*point.y;
  float coarse=fbm(t/285.),mid=fbm(t/39.),fine=noise2(t/2.1);
  float nearGround=1.-smoothstep(49.,720.,dist);
  float speck=detail>.2?mix(.5,noise2(m2(t)*2.17),nearGround):.5;
  if(detail>.52 && slope>.12){
    vec3 axis=pow(abs(N),vec3(4.));axis/=dot(axis,vec3(1.));
    float rockBands=axis.x*noise2(vec2(p.y,point.y)*.47)+axis.z*noise2(vec2(p.x,point.y)*.47)+axis.y*fine;
    fine=mix(fine,rockBands,smoothstep(.12,.46,slope));
  }
  float vegetation=info.y*(1.-smoothstep(.17,.67,slope));
  float stratum=fbm(vec2((p.x+p.y)*.0051,(point.y+p.y*.13)*.022));
  float rock=smoothstep(.17,.54,slope+(mid-.45)*.31+point.y*.000043+(stratum-.5)*.29);
  float snowline=1450.+info.z*820.+N.z*122.-rain*83.;
  float snow=smoothstep(-218.,256.,point.y-snowline+(coarse-.5)*670.+(mid-.5)*310.-slope*695.+(fine-.5)*99.);
  vec3 grass=mix(vec3(.10,.214,.121),vec3(.52,.548,.295),coarse);
  grass=mix(grass,vec3(.74,.50,.295),info.z);
  float zone=info.a;
  float farm=(1.-smoothstep(.09,.31,abs(N.y-1.)))*(1.-vegetation)*(1.-rock)*(1.-smoothstep(.04,.4,zone));
  vec2 warp=vec2(coarse-.5,mid-.5)*104.+vec2(stratum-.5,coarse-.5)*64.;
  float field=detail>.2?fbm(m2(p+warp)/175.):noise2(m2(p+warp)/175.);
  grass+=vec3(.26,.19,.083)*(field-.5)*farm;
  grass=mix(grass,vec3(.52,.399,.24),.59*smoothstep(.19,.38,info.z));
  grass*=1.+(speck-.5)*.21*nearGround;
  if(detail>.2 && dist<210.){
    float localDetail=1.-smoothstep(32.,210.,dist);
    vec2 lawn=m2(p+warp*.004);
    float thatch=noise2(lawn*vec2(12.7,4.93));
    float fleck=noise2(m2(lawn)*vec2(5.6,9.1));
    grass*=1.+((thatch-.5)*.29+(fleck-.5)*.18)*localDetail;
    grass+=vec3(.12,.071,.039)*localDetail*smoothstep(.82,.97,thatch);
  }
  vec3 forest=mix(vec3(.038,.118,.082),vec3(.183,.285,.15),mid);
  vec3 albedo=mix(grass,forest,vegetation);
  vec3 stone=mix(vec3(.083,.105,.127),vec3(.618,.57,.533),coarse*.31+mid*.27+stratum*.42);
  stone=mix(stone,vec3(.71,.47,.31),info.z*.65);
  albedo=mix(albedo,stone,rock);
  albedo=mix(albedo,vec3(.78,.712,.536),1.-smoothstep(2.,12.,info.x+mid*5.));
  albedo=mix(albedo,vec3(.987,.99,1.),snow*(1.-info.z));
  vec2 road=abs(fract(p/128.+.5)-.5)*128.;
  float roadmask=(1.-smoothstep(3.,4.7,min(road.x,road.y)))*smoothstep(.21,.58,zone)*(1.-smoothstep(.008,.055,slope));
  albedo=mix(albedo,vec3(.275,.282,.281),roadmask);
  float change=(stratum-.5)*.48+(mid-.5)*.75+(fine-.5)*.24+(speck-.5)*.2;
  albedo*=1.+change*(1.14-.82*snow);
  vec3 face=normalize(cross(dFdx(point),dFdy(point)));
  if(face.y<0.)face=-face;
  N=normalize(mix(N,face,.095)+vec3(fine-.5,0.,mid-.5)*(.19+rock*.55));
  float lit=max(0.,dot(N,lightDir));
  float cloudShade=1.-.33*smoothstep(.49,.72,noise2((p-clockTime*7.)/1320.)+cover*.16);
  float shade=terrainShade(point)*cloudShade;
  color=albedo*(ambient*(.61+.39*N.y)+lightTint*lit*shade);
  color+=albedo*vec3(.037,.061,.092)*daylight*(1.-lit)*N.y;
  color*=1.-rain*.092*(1.-snow);
  color*=shadow(point)*clamp(length(norm),.64,1.035);
  color+=landingLight(point)*albedo;
  float hamlet=smoothstep(.16,.6,zone)*(1.-smoothstep(.035,.103,slope));
  color+=hamlet*(1.-daylight)*vec3(.94,.63,.27)*smoothstep(.5,.73,noise2(p/31.))*.31;
  color+=vec3(1.,.58,.21)*roadmask*zone*(1.-daylight)*.75;
 }
 color=stamped(color,point,info.x<0.,true)+fireLight(point);
 gl_FragColor=vec4(fogged(color,path)+(rand(gl_FragCoord.xy)-.5)*.008,1.);
}`;
const urbanVert = `
varying vec3 point,N,local;
varying vec4 tint;
attribute vec4 paint;
void main(){
 point=(modelMatrix*vec4(position,1.)).xyz;
 local=position;N=normal;tint=paint;
 gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
}`;
const urbanFrag =
  common +
  impactLayer +
  `
varying vec3 point,N,local;
varying vec4 tint;
void main(){
 vec3 v=point-cameraPosition;
 vec3 base=tint.rgb;
 float lamp=0.;
 if(tint.a>.5&&abs(N.y)<.25){
   vec2 u=vec2(local.x+local.z,local.y)/vec2(3.6,3.32);
   vec2 a=fract(u);
   float windowpane=step(.18,a.x)*step(.31,a.y);
   if(tint.a>1.5)windowpane*=step(.55,a.y);
   base=mix(base,mix(vec3(.077,.144,.21),haze,.32),windowpane*.8);
   lamp=windowpane*step(.72,rand(floor(u)))*(1.-daylight);
 }else if(tint.a< -2.5){
   vec2 chips=local.xz+vec2(.73,.45)*local.y;
   base*=.55+.54*noise2(chips*4.2)+.23*noise2(chips*29.);
 }else if(tint.a<-.5){
   vec2 p=local.xz;
   base*=.8+.3*noise2(p*.085)+.12*(noise2(p*6.)-.5);
   if(abs(p.x)<24.) base*=1.-.24*(1.-smoothstep(.5,3.,abs(abs(p.x)-3.2)))*noise2(p/vec2(.24,54.));
 }
 float diffuse=max(0.,dot(N,lightDir));
 vec3 color=base*((ambient+lightTint*diffuse*terrainShade(point))*shadow(point)+landingLight(point));
 color+=vec3(1.,.71,.35)*lamp+fireLight(point);
 if(tint.a< -1.5 && tint.a> -2.5)color+=base*(1.-daylight)*.34;
 color=stamped(color,point,false,false);
 gl_FragColor=vec4(fogged(color,v),1.);
}`;
const treeVert = `
attribute vec4 grove,botany;
varying vec2 coord;
varying vec3 point;
varying vec4 leaf;
uniform float groveRange,detail;
void main(){
 vec3 root=(modelMatrix*vec4(grove.xyz,1.)).xyz;
 float dist=distance(cameraPosition,root);
 float drop=(1.-smoothstep(groveRange*.65,groveRange,dist));
 float thin=smoothstep(720.,2150.,dist)*(1.-detail)*.7;
 leaf=botany;
 if(fract(botany.w*29.)<thin||dist>groveRange){gl_Position=vec4(2.,2.,2.,1.);return;}
 vec3 eyeDir=normalize(cameraPosition-root);
 vec3 right=normalize(vec3(eyeDir.z+.00001,0.,-eyeDir.x));
 vec3 vertical=mix(vec3(0.,1.,0.),cross(eyeDir,right),smoothstep(.52,.96,eyeDir.y));
 if(position.z>.5){
   // Two more rotated leaf clusters add volume and parallax on close passes.
   float close=1.-smoothstep(170.+detail*180.,440.+detail*325.,dist);
   if(close<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
   float angle=botany.w+position.z*2.12;
   right=vec3(cos(angle),0.,sin(angle));
   float side=position.z>1.5?1.:-1.;
   root+=right*side*botany.x*.097;
   leaf.w+=side*1.23;leaf.z=clamp(leaf.z+side*.103,0.,1.);
   drop*=.93*close;
 }
 coord=uv;
 float f=position.y+.5;
 point=root+right*(position.x*botany.x*1.15*drop)+vertical*((f-.58)*grove.w*1.21*drop)+vec3(0.,.5*grove.w*drop,0.);
 gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
}`;
const treeFrag =
  common +
  impactLayer +
  `
varying vec2 coord;
varying vec3 point;
varying vec4 leaf;
void main(){
 float y=(coord.y-.155)*1.19;
 float x=coord.x-.5+.025*sin(leaf.w)*(y+.43);
 float d=length(point-cameraPosition);
 float f=noise2(coord*vec2(26.,47.)+leaf.w*34.);
 float n=f;
 if(d<960.)n=.68*f+.32*noise2(coord*vec2(108.,129.)+leaf.w*21.);
 if(d<330.){
   float branch=noise2(coord*vec2(75.,227.)+vec2(leaf.w*33.,abs(x)*21.));
   n=.67*n+.33*branch;
   if(y>.21 && abs(x)>.057 && branch<.094)discard;
 }
 float bark=.018*(1.18-y);
 bool pine=leaf.y<.5;
 float w=pine?(1.-y)*(.47+.091*cos(y*57.+leaf.w)):.42*sqrt(sat(1.-pow(abs((y-.58)/.43),2.)));
 if(leaf.y>1.5)w*=.86+.19*sin(y*14.+leaf.w);
 w*=.69+.46*n+.088*sin(28.*y+leaf.w+sign(x));
 bool stem=y<.19||abs(x)>w;
 if((stem&&abs(x)>bark)||y>=1.)discard;
 vec3 tint=pine?mix(vec3(.048,.124,.094),vec3(.173,.274,.154),leaf.z):mix(vec3(.119,.236,.108),vec3(.37,.405,.151),leaf.z);
 if(stem)tint=vec3(.19,.126,.082);
 tint*=.41+.53*y+.42*n;
 vec3 normalTree=normalize(vec3(x*1.8,y-.24,.63));
 float diffuse=.43+.57*sat(dot(normalTree,lightDir));
 tint*=ambient+lightTint*terrainShade(point)*diffuse+fireLight(point);
 tint=stamped(tint,point,false,false);
 gl_FragColor=vec4(fogged(tint,point-cameraPosition),1.);
}`;
const metalVert = `
attribute vec4 paint;
varying vec3 point,N,local;
varying vec4 tint;
void main(){
 point=(modelMatrix*vec4(position,1.)).xyz;
 N=normalize(mat3(modelMatrix)*normal);tint=paint;
 local=position;
 gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
}`;
const metalFrag =
  common +
  `
varying vec3 point,N,local;
varying vec4 tint;
void main(){
 vec3 n=normalize(N);if(!gl_FrontFacing)n=-n;
 vec3 d=normalize(point-cameraPosition),r=reflect(d,n);
 float facing=sat(dot(n,-d)),fres=pow(1.-facing,3.);
 float gloss=tint.a;
 float light=sat(dot(n,lightDir)), sh=shadow(point);
 float sky=smoothstep(-.25,.35,r.y);
 vec3 env=mix(vec3(.092,.116,.126)*daylight,airColor(r),sky);
 float metallic=smoothstep(.72,.95,gloss);
 // Microfacet highlight with a clearcoat Fresnel term.
 vec3 halfAngle=normalize(lightDir-d);
 float nh=sat(dot(n,halfAngle));
 float micro=noise2((local.xz+local.y*.38)*24.)-.5;
 float rough=clamp(1.-gloss*.83+micro*.038,.154,.95);
 float a2=rough*rough*rough*rough;
 float den=nh*nh*(a2-1.)+1.;
 float distribution=a2/max(.000001,3.14159*den*den);
 float k=(rough+1.)*(rough+1.)*.125;
 float geom=light*mix(1.,.68,metallic)/max(.04,4.*mix(facing,1.,k)*mix(light,1.,k));
 float spec=min(2.34,distribution*geom*(.068+.25*metallic+.74*pow(1.-sat(dot(-d,halfAngle)),5.)));
 vec3 col=tint.rgb*(ambient*(1.175+.11*n.y)+(.155+.845*light)*lightTint*sh);
 col*=1.+micro*.031;
 col+=fireLight(point)*.66;
 col+=lightTint*gloss*sh*(spec*1.18+pow(sat(dot(r,lightDir)),8.)*.16);
 col=mix(col,env*(.7+metallic*.46),sat((.09+.62*fres)*gloss+.52*metallic));
 col=min(col,vec3(.76))+.22*(1.-exp(-max(col-.76,vec3(0.))*4.));col+=mix(skyTop,lightTint,.48)*fres*.18*daylight;
 if(tint.a<0.)col=tint.rgb;
 gl_FragColor=vec4(col,1.);
}`;
const finishFrag = `
uniform sampler2D frameMap;
uniform vec2 screenSize;
uniform float rain,clockTime,detail,underCloud,fade;
varying vec2 st;
float hash(vec2 x){return fract(sin(dot(x,vec2(154.3,82.1)))*4512.12);}
vec3 readColor(vec2 uv){return texture2D(frameMap,uv).rgb;}
void main(){
 vec2 pix=1./screenSize;
 vec3 c=readColor(st);
 if(detail>.2){
  vec3 a=readColor(st+vec2(pix.x,0.)),b=readColor(st-vec2(pix.x,0.));
  vec3 d=readColor(st+vec2(0.,pix.y)),e=readColor(st-vec2(0.,pix.y));
  vec3 avg=(a+b+d+e)*.25;
  float edge=length(max(max(a,b),max(d,e))-min(min(a,b),min(d,e)));
  c=mix(c,avg,smoothstep(.12,.72,edge)*.46);
  if(detail>.55){
   vec3 glow=(readColor(st+pix*5.)+readColor(st-pix*5.)+readColor(st+pix*vec2(5.,-5.))+readColor(st+pix*vec2(-5.,5.)))*.25;
   c+=max(vec3(0.),glow-.83)*.15;
  }
 }
 if(rain>.42&&underCloud>0.){
   vec2 p=(st+vec2(-.23,1.)*clockTime*1.8)*vec2(420.,18.);
   p.x+=p.y*3.;
   float drop=step(.934,hash(floor(p)))*(1.-smoothstep(0.,.4,abs(fract(p.x)-.5)))*(1.-smoothstep(0.,.49,abs(fract(p.y)-.5)));
   c+=drop*(rain-.42)*.66*underCloud;
 }
 vec2 q=st-.5;
 c*=1.035-.33*dot(q,q);
 gl_FragColor=vec4(c*fade,1.);
}`;
