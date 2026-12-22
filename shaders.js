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
uniform sampler2D grainMap,skyMap,topography;
uniform vec3 stripInfo;
uniform float wetGlass;
uniform sampler2D groundDepth,hullDepth,buildingDepth;
uniform mat4 buildingMatrix;
uniform float buildingPixel;
uniform mat4 groundMatrix,hullMatrix;
float sat(float a){return clamp(a,0.,1.);}
float rand(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
float noise2(vec2 uv){return texture2D(grainMap,uv/256.).r;}
vec2 m2(vec2 u){return mat2(.83,.55,-.55,.83)*u;}
float fbm(vec2 uv){
  if(detail<.2)return noise2(uv)*.63+noise2(m2(uv)*2.13)*.37;
  return noise2(uv)*.53+noise2(m2(uv)*2.13)*.27+noise2(uv*4.51)*.13+noise2(m2(uv)*9.8)*.07;
}
uniform float flashSky;
vec3 airColor(vec3 d){
 float mu=sat(dot(sun,d)),elev=sat(d.y);
 float height=sat(eyeY/10700.);
 vec3 c=mix(haze,skyTop,pow(smoothstep(-.045,.67,elev),.56));
 c+=dusk*vec3(.24,-.086,-.192)*exp(-7.*elev)*(.23+.77*mu);
 float mie=.039/pow(1.07-mu,.79);
 c+=mix(vec3(.63,.75,.97),vec3(1.,.52,.192),dusk)*mie*daylight*(1.-rain*.77)*(.93-height*.65);
 c+=(vec3(.084,.105,.146)*daylight+vec3(.418,.169,.028)*dusk)*pow(mu,10.)*(1.-rain*.77);
 c+=vec3(.67,.394,.185)*pow(mu,118.)*(daylight*.36+dusk*.63)*(1.-rain*.88);
 c+=vec3(.42,.51,.645)*flashSky;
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
float district(vec3 p){
 if(buildingPixel<0.)return 1.;
 return depthShade(buildingDepth,buildingMatrix,p,.78*buildingPixel,.00031);
}
float terrainShade(vec3 p){
 if(texel.x<0.)return 1.;
 return depthShade(groundDepth,groundMatrix,p,texel.x,.00074);
}
float shadow(vec3 p){
 if(texel.y<0.)return 1.;
 return depthShade(hullDepth,hullMatrix,p,texel.y,.0016);
}
float cloudShadow(vec3 point){
 vec2 p=(point.xz+cloudOffset+vec2(8.4,3.5)*clockTime+
   lightDir.xz*(2580.-point.y)/max(.26,lightDir.y))*.00039;
 float density=noise2(p*1.19)*.72+noise2(p*3.78)*.28;
 return 1.-.48*smoothstep(.15,.55,cover)*smoothstep(.48,.804,density+.213*cover);
}
vec3 fogged(vec3 c,vec3 v){
 float dist=length(v);vec3 d=v/max(.001,dist);
 float h=exp(-max(0.,eyeY+v.y*.4)/5200.);
 float warm=pow(sat(dot(d,sun)),5.)*dusk;
 float fog=1.-exp(-dist*(.000071+rain*rain*.00074)*h*(1.+.38*warm));
 vec4 sky=texture2D(skyMap,gl_FragCoord.xy/screenSize);
 float b=eyeY<2130.?(2130.-eyeY)/max(.001,d.y):max(0.,(eyeY-3480.)/max(.001,-d.y));
 float veil=smoothstep(b,b+1160.,dist)*sky.a; 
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
uniform vec2 viewScale,viewCentre;
uniform vec3 eye;
uniform int steps;
varying vec2 st;

// Two noise scales carve the top of the cumulus, with the densest water at its base.
float field(vec3 p) {
 vec3 q = (p+vec3(cloudOffset.x+clockTime*8.4,0.,cloudOffset.y+clockTime*3.5))*vec3(.00039,.00081,.00039)/64.;
 float n=texture(vapor,q).r*.518+texture(vapor,q*2.).r*.267+
         texture(vapor,q*5.).r*.135+texture(vapor,q*13.).r*.08;
 float h=(p.y-2130.)/1350.;
 float mass=n-.65+cover*.333-.252*pow(abs(h*2.-.82),2.);
 if(detail>.52 && mass>-.07 && mass<.12) {
   float ridge=abs(texture(vapor,q*24.).r-.5);
   mass+=(ridge-.17)*.145+(texture(vapor,q*53.).r-.5)*.044;
 }
 return sat(mass*10.)*smoothstep(0.,.113,h)*(1.-smoothstep(.73,1.,h));
}
void main(){
 vec3 d=normalize(viewAxes*vec3(((st+viewCentre)*2.-1.)*viewScale,-1.));
 vec3 c=airColor(d);
 float mu=dot(d,sun),luna=sat(-mu);
 float glow=(1.-rain*.94)*smoothstep(-.085,.035,sun.y);
 vec2 star=(d.xz/(abs(d.y)+1.))*385.;
 vec2 cell=floor(star);
 vec2 delta=fract(star)-vec2(rand(cell+5.71),rand(cell+7.22))*.59-.2;
 float sparkle=smoothstep(.964,1.,rand(cell))*(1.-smoothstep(.02,.34,length(delta)));
 float scatter=noise2(star*.047)*smoothstep(.82,1.,1.-abs(d.x-.4*d.z));
 c+=(sparkle*vec3(.81,.87,1.)+.048*scatter)*(1.-daylight)*smoothstep(.02,.45,d.y);
 float moonDisc=smoothstep(.99982,.99989,luna);
 float lunar=.73+.22*noise2(d.xy*495.);
 c+=vec3(.78,.872,1.)*(lunar*moonDisc+.115*pow(luna,110.)+.18*pow(luna,2400.))*(1.-daylight);
 float highSky=smoothstep(.035,.29,d.y)*(1.-smoothstep(7500.,9400.,eye.y));
 if(highSky>.004){
  vec2 cirrus=(eye.xz+cloudOffset+(8600.-eye.y)*d.xz/max(.03,d.y)+clockTime*vec2(19.,2.))*vec2(.00094,.0078);
  cirrus.y+=noise2(cirrus*.026)*5.;
  float veil=smoothstep(.53,.86,fbm(cirrus)*.73+noise2(cirrus*.114)*.27);
  c=mix(c,ambient*.8+lightTint*.68,veil*highSky*.41*(.57+cover));
 }
 float disk=smoothstep(.999899,.999956,mu);
 c+=vec3(1.,.845,.625)*(1.35*disk+pow(sat(mu),3400.)*.54+pow(sat(mu),420.)*.189)*glow;
 float cosY=abs(d.y)<.0001?.0001:d.y;
 float t1=(2130.-eye.y)/cosY,t2=(3480.-eye.y)/cosY;
 float lo=max(0.,min(t1,t2)),hi=min(30500.,max(t1,t2));
 float trans=1.;vec3 sum=vec3(0.);
 if(hi>lo){
   int count=steps+int(clamp((hi-lo)/600.,0.,20.));float stride=(hi-lo)/float(count);
   float t=lo+stride*(.18+.64*texture2D(grainMap,(gl_FragCoord.xy+.5)/256.).r);
   for(int i=0;i<56;i++){
     if(i>=count||trans<.009)break;
     vec3 p=eye+d*t;
     float den=field(p)*(1.-smoothstep(14200.,30500.,t));
     if(den>.002){
       float h=sat((p.y-2130.)/1350.);
       float shade=field(p+lightDir*156.)*1.45;
       if(detail>.21) shade+=field(p+lightDir*425.)*1.22;
       if(detail>.62) shade+=field(p+lightDir*843.)*.74;
       float scatter=exp(-shade*1.46);
       float powder=1.-exp(-den*3.8);
       vec3 base=mix(vec3(.042,.057,.103),vec3(.348,.416,.52),daylight);
       base=mix(base,vec3(.48,.294,.274),dusk*.57);
       vec3 cloud=base*(.905+h*.54+.17*powder);
       cloud+=lightTint*(.065+.72*scatter+.105*powder+.14*h)*mix(vec3(.91,.93,.99),vec3(1.,.94,.825),dusk);
       cloud+=lightTint*scatter*pow(sat(mu),12.)*.59;
       cloud*=1.-.53*rain;
       cloud+=flashSky*(.15+.64*den)*vec3(.66,.78,1.);
       cloud=mix(cloud,haze,smoothstep(3400.,31000.,t)*.68);
       float extinction=1.-exp(-stride*den*.00465);
       sum+=trans*extinction*cloud;trans*=1.-extinction;
     }
     t+=stride;
   }
 }
 c=c*trans+sum;
 c+=vec3(.8,.44,.215)*glow*pow(sat(mu),56.)*(.076+.13*trans);
 c=min(c,vec3(.761))+.239*(1.-exp(-max(c-.761,vec3(0.))*4.09));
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
 // Crosswind chop rides over the long swell. Mipmapped gradients suppress
 // aliasing of ripples when looking almost parallel to the water.
 vec2 w=m2(p)*.28;
 float small=1.-smoothstep(450.,4000.,dist);
 vec2 drift=vec2(.91,.35)*speed;
 float h=noise2(w*vec2(.38,.71)+drift*.35)-.5;
 float h2=noise2(m2(w)*vec2(.77,1.92)-drift*.62)-.5;
 float fine=detail>.25?noise2(w*vec2(2.41,6.49)+drift)-.5:0.;
 vec2 chop=m2(p)+vec2(h,h2)*.72;
 vec2 ripple=vec2(noise2(chop*vec2(.72,2.4)+drift*.76),noise2(m2(chop)*vec2(1.71,3.36)-drift*1.07))-.5;
 vec2 swell=vec2(noise2(p*.035+drift*.061),noise2(m2(p)*.068-drift*.081))-.5;
 vec3 n=vec3(.066*h+.083*h2,1.,.114*(h-h2*.55+fine*.69));
 n.xz+=ripple*vec2(.135,.22)*(1.-smoothstep(88.,700.,dist));
 n.xz+=swell*.054;
 n.xz*=.12+.88*small;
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
 float fr=.064+.811*pow(1.-sat(-dot(n,d)),3.38);
 vec3 base=mix(vec3(.111,.528,.486),vec3(.024,.191,.233),smoothstep(.12,38.,depth+4.2*h));
 base*=.67+.33*cloudShadow(point);
 float caustic=1.-smoothstep(.002,.093,abs(h+h2*.68+fine*.3));
 base+=vec3(.088,.131,.123)*(caustic+.57*h2)*(1.-smoothstep(.38,9.,depth));
 vec3 sky=airColor(r);
 if(reflection>.5){
   vec4 clip=reflected*vec4(point,1.);
   vec2 uv=clip.xy/clip.w*.5+.5+vec2(n.x,n.z)*(.32+.16*small);
   float ins=1.-smoothstep(.34,.49,max(abs(uv.y-.5),abs(uv.x-.5)));
   sky=mix(sky,texture2D(reflectionMap,uv).rgb,ins);
 }
 vec3 color=mix(base*(ambient*1.6+.32*lightTint),sky,fr);
 float glint=sat(dot(lightDir,r));
 color+=lightTint*(pow(glint,580.)*1.36+pow(glint,65.)*.29);
 float foam=sat((1.-smoothstep(.15,2.2,depth))*(.7+h2*.6)+wake);
 color+=.027*lightTint*small*pow(sat(dot(-d,lightDir)),4.);
 return mix(color,vec3(.9,.95,1.)*(ambient+.5*lightTint),sat(foam+(.86+fine*.7)*(1.-smoothstep(.06,.43,abs(depth-(1.65+sin(speed*.76+h)*.56)+h2*.51)))));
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
  vec2 t=p+vec2(.38,.72)*point.y;
  float macro=noise2(t/432.);
  vec4 mottled=texture2D(topography,t/514.);
  vec4 fine=texture2D(topography,m2(t)/82.);
  float coarse=.66*macro+.34*mottled.r;
  float dry=info.z,zone=info.w;
  float rockiness=mottled.g*1.01-.46;
  float rock=smoothstep(.045,.354,slope+rockiness*.28+point.y*.00008);
  float snowline=1550.+dry*756.+N.z*150.-rain*80.;
  float vegetation=info.y*(1.-smoothstep(.095,.58,slope));
  float steppe=1.-smoothstep(.025,.21,slope);
  float alt=point.y;
  // Ground cover varies by moisture, slope and altitude. Crags use two
  // projections to keep ledges visible along steep rock walls.
  vec3 grass=mix(vec3(.165,.227,.134),vec3(.495,.538,.277),coarse);
  grass=mix(grass,vec3(.68,.49,.272),dry*.89);
  grass*=1.+(mottled.r-.5)*.24+(fine.r-.5)*.22;
  vec2 cut=p/vec2(14.6,57.);
  vec2 farmP=m2(p+vec2(75.*macro,39.*noise2(p/508.)));
  vec2 index=floor(farmP/vec2(581.,376.));
  float grow=rand(index);
  vec2 plots=fract(farmP/vec2(581.,376.));
  vec2 bed=plots*vec2(2.+step(.63,grow),1.+step(.33,grow));
  vec2 margin=min(fract(bed),1.-fract(bed))*vec2(238.,210.);
  float edge=min(margin.x,margin.y);
  float selection=rand(index*7.+floor(bed));
  float farmland=(1.-smoothstep(.0024,.03,slope))*(1.-smoothstep(208.,850.,alt))*
    (1.-smoothstep(.08,.61,zone))*(1.-vegetation)*(1.-dry)*smoothstep(.25,.49,noise2(p/1024.));
  float heads=selection>.5?farmP.x:farmP.y;
  float crops=sin(heads*1.32)*.036+sin(heads*.29)*.023;
  float furrows=(1.-smoothstep(160.,1100.,dist))*crops;
  vec3 field=mix(vec3(.228,.323,.129),vec3(.625,.524,.283),selection);
  field=mix(field,vec3(.46,.346,.203),smoothstep(.78,1.,selection));
  field*=.91+furrows+(fine.g-.5)*.125+(coarse-.5)*.19;
  field=mix(vec3(.204,.216,.133),field,smoothstep(.4,2.8,edge+fine.g-.56));
  float strip=1.-smoothstep(.018,.046,abs(fract(cut.x)-.5));
  float mowing=.034*sin(cut.x*3.14159)+.012*strip;
  // The closest runway patch follows each airport's actual offset.
  vec2 rwy=abs(point.xz-stripInfo.xy);
  float airfield=(1.-smoothstep(1.,45.,max(abs(point.x-stripInfo.x-106.)-351.,rwy.y-stripInfo.z-89.)));
  grass=mix(grass,field,farmland*(1.-airfield));
  grass=mix(grass,vec3(.34,.416,.208)*(1.+mowing*1.8+(macro-.5)*.41+(fine.r-.5)*.31),airfield*.89);
  if(dist<420.){
    vec4 sward=texture2D(topography,p*vec2(.213,.329));
    float light=(sward.r-.5)*.35+(sward.a-.5)*.39;
    grass*=1.+light*(1.-smoothstep(25.,408.,dist));
  }
  vec3 forest=mix(vec3(.059,.121,.087),vec3(.203,.327,.179),mottled.r*.67+fine.r*.33);
  vec4 spruce=texture2D(topography,p/538.);
  float crowns=(spruce.b-.3);
  forest*=.97+crowns*.755;
  vec3 albedo=mix(grass,forest,min(1.,vegetation*1.35));
  float band=0.;
  if(rock>.01||alt>1230.){
    vec2 rockP=vec2(.84*p.x+.53*p.y,alt*1.71+.34*p.y-.23*p.x);
    vec4 ledge=texture2D(topography,rockP/193.);
    vec4 face=texture2D(topography,vec2(p.y*.75-p.x*.51,alt+p.x*.16)/87.);
    band=ledge.g*.53+face.r*.2+.27*mottled.r;
    float lithology=smoothstep(.13,.85,band+(macro-.5)*.27);
    vec3 stone=mix(vec3(.064,.085,.113),vec3(.653,.616,.553),lithology);
    stone=mix(stone,vec3(.68,.47,.30),dry*.55);
    stone*=.9+.22*face.g;
    albedo=mix(albedo,stone,rock);
    // Snow survives on shelves and in the shady creases of the mountains.
    float snow=smoothstep(-105.,134.,alt-snowline+(coarse-.5)*610.+(band-.5)*573.-slope*1230.+(fine.r-.5)*237.);
    albedo=mix(albedo,vec3(.876,.908,.937)*(.93+.116*mottled.r),snow*(1.-dry));
    N=normalize(N+vec3(ledge.g-.5,band-.52,face.r-.5)*rock*.68);
  }
  float beach=1.-smoothstep(2.,10.,info.x+fine.r*4.+mottled.g*2.);
  albedo=mix(albedo,vec3(.777,.688,.508)*(.74+.4*fine.r)*(.73+.27*smoothstep(0.,1.6,info.x)),beach);
  vec2 street=abs(fract(p/128.+.5)-.5)*128.;
  float rd=min(street.x,street.y);
  float hamlet=smoothstep(.065,.47,zone)*(1.-smoothstep(.008,.064,slope));
  float roadmask=1.-smoothstep(4.3,5.,rd);
  float walk=1.-smoothstep(6.2,7.,rd);
  float lane=(1.-smoothstep(.048,.197,rd))*step(.36,fract(max(street.x,street.y)*.17))*(1.-smoothstep(106.,650.,dist));
  vec3 blocks=mix(vec3(.322,.345,.254),vec3(.394,.377,.343),spruce.r);
  blocks=mix(blocks,vec3(.491,.473,.41),walk);
  blocks=mix(blocks,vec3(.195,.214,.218)+.49*lane,roadmask);
  // Road traffic is a distant surface detail, fading out before ground level.
  vec3 headlights=vec3(0.);
  if(hamlet>.02&&rd<5.&&detail>.2){
    vec2 road=street.x<street.y?p.xy:p.yx;
    float curb=(fract(road.x/128.+.5)-.5)*128.;
    float row=floor(road.x/128.+.5);
    float seed=rand(vec2(row,curb<0.?23.:11.));
    float along=sign(curb)*road.y-clockTime*(7.3+7.6*seed)+615.*seed;
    float gap=61.+77.*seed;
    float localZ=(fract(along/gap+.5)-.5)*gap;
    float dx=abs(rd-2.21);
    float car=1.-smoothstep(.69,1.17,max(dx,abs(localZ)*.421));
    float paint=rand(vec2(row,floor(along/gap+.5)));
    float visible=smoothstep(16.,87.,cameraPosition.y-point.y)*(1.-smoothstep(850.,2200.,dist));
    vec3 body=mix(vec3(.137,.208,.259),vec3(.78,.747,.705),paint);
    if(paint<.18)body=vec3(.56,.11,.054);
    blocks=mix(blocks,body*(1.-.61*smoothstep(.8,1.36,abs(localZ))),car*visible);
    float glow=1./(1.+1.13*dx*dx+pow(abs(localZ-2.)*.46,2.));
    headlights=vec3(1.,.85,.61)*(glow+.26*exp(-.35*dx-.12*abs(localZ-5.)));
    headlights+=vec3(.93,.043,.008)*exp(-1.45*dx-abs(localZ+2.));
    headlights*=visible;
  }
  float side=max(street.x,street.y);
  float ao=smoothstep(5.,26.,abs(side-32.))*.31;
  albedo=mix(albedo,blocks*(.73+ao),hamlet);
  vec3 face=normalize(cross(dFdx(point),dFdy(point)));
  if(face.y<0.)face=-face;
  N=normalize(mix(N,face,.064)+vec3(fine.r-.5,0.,fine.g-.5)*.094);
  float lit=max(0.,dot(N,lightDir));
  float shade=terrainShade(point)*cloudShadow(point)*district(point);
  color=albedo*(ambient*(.71+.29*N.y)+lightTint*lit*shade);
  color+=albedo*vec3(.089,.132,.176)*daylight*(1.-lit)*N.y;
  color*=1.-rain*.112;
  color*=shadow(point)*clamp(length(norm),.55,1.035);
  color+=landingLight(point)*albedo;
  float lamps=(1.-smoothstep(0.,4.,abs(rd-5.)))*(1.-smoothstep(0.,10.,abs(fract(side/32.)-.5)*32.));
  color+=hamlet*(1.-daylight)*headlights;
  color+=hamlet*(1.-daylight)*vec3(1.,.633,.292)*(.145+.9*lamps+.21*roadmask);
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
 local=position;N=normalize(mat3(modelMatrix)*normal);tint=paint;
 gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
}`;
const urbanFrag =
  common +
  impactLayer +
  `
varying vec3 point,N,local;
varying vec4 tint;
void main(){
 // Weathered concrete, rubber left by landing gear and reflective runway paint.
 vec3 v=point-cameraPosition;
 float dist=length(v);
 vec3 d=normalize(v);
 vec3 base=tint.rgb;
 vec3 spec=vec3(0.);
 vec3 lamp=vec3(0.);
 vec3 n=normalize(N);
 if(tint.a>.5 && abs(n.y)<.25){
   float type=tint.a;
   float wide=step(1.5,type);
   float tower=step(2.5,type);
   vec2 u=vec2(local.x+local.z,local.y)/vec2(mix(3.58,2.56,wide),3.37);
   vec2 a=fract(u);
   vec2 unit=floor(u);
   float trim=mix(.128,.053,wide);
   float fade=1.-smoothstep(.45,1.5,length(fwidth(u)));
   float pane=step(trim,a.x)*step(.29-.112*wide,a.y);
   float frame=step(.045,min(a.x,a.y));
   float blind=rand(unit+29.2);
   float office=rand(unit.yx+4.81);
   vec3 r=reflect(d,n);
   float light=pow(sat(dot(r,sun)),138.);
   vec3 horizon=mix(vec3(.059,.097,.118),airColor(r)*.7,smoothstep(-.36,.48,r.y));
   vec3 glass=mix(vec3(.164,.216,.253),horizon,.49+.17*tower);
   glass*=.68+.42*office;
   glass+=vec3(.076)*step(blind*.52+.48,a.y)*step(.41,blind);
   base=mix(base,glass,mix(.514+.212*wide,pane,fade));
   base*=mix(.964,.72+.28*frame,fade);
   base*=1.-.31*(1.-smoothstep(.0,.065,abs(a.y-.24)))*fade;
   vec3 panelSky=mix(vec3(.17,.23,.28),horizon,smoothstep(-.25,.27,r.y));
   spec+=mix(.5,pane,fade)*(lightTint*light*.71+panelSky*(.19+.35*tower)*daylight);
   spec+=vec3(.047,.052,.063)*(1.-pane)*daylight;
   lamp=mix(vec3(1.,.646,.312),vec3(.72,.86,.97),smoothstep(.55,.92,blind))*pane*step(.65,office)*(1.-daylight)*(.36+.61*fade);
 }else if(tint.a< -2.5){
   vec2 chips=local.xz+vec2(.73,.45)*local.y;
   base*=.55+.54*noise2(chips*4.2)+.23*noise2(chips*29.);
 }else if(tint.a<-.5){
   vec2 p=local.xz;
   float paint=step(tint.a,-1.52);
   float taxi=step(104.,p.x);
   float concrete=step(165.,p.x)*(1.-step(397.,p.x));
   vec4 grains=texture2D(topography,p/8.);
   vec4 face=texture2D(topography,p/63.);
   float wear=noise2(p*vec2(.23,.018));
   float gravel=.47*(grains.r-.5)+.44*(grains.a-.5);
   vec2 panel=p/vec2(5.56,6.85);
   vec2 joint=abs(fract(panel+.5)-.5);
   vec2 size=clamp(fwidth(panel),.001,.6);
   float line=1.-smoothstep(.001,.012+size.x,min(joint.x,joint.y));
   float asphalt=.79+.185*face.r+.1*wear+gravel;
   float slab=.81+.09*rand(floor(panel))+.11*face.r+gravel*.52;
   float seam=line*(1.-smoothstep(82.,396.,dist));
   float roller=smoothstep(.447,.53,abs(fract(p.x/3.6)-.5));
   base*=mix(asphalt-.037*roller,slab,concrete)*(1.-seam*mix(.079,.41,concrete));
   if(paint>.5)base*=.76+.28*smoothstep(.11,.37,grains.r+face.g*.21);
   if(abs(p.x)<25.){
     float distEnd=stripInfo.z-abs(p.y);
     float touchdown=smoothstep(39.,285.,distEnd)*(1.-smoothstep(472.,1140.,distEnd));
     float rubber=1.-smoothstep(.64,4.3,abs(abs(p.x)-3.61));
     float streak=noise2(vec2(p.x*4.05,p.y*.009));
     float scratch=noise2(vec2(p.x*21.,p.y*.114));
     float skid=rubber*(.22+.69*touchdown)*(.21+.56*streak+.49*scratch);
     base*=1.-skid*(.84-paint*.32);
   }
   float wet=wetGlass*(.46+.55*smoothstep(.33,.69,face.g+.25*wear));
   vec3 ripple=normalize(vec3((grains.r-.5)*.057,1.,(grains.g-.5)*.052));
   vec3 r=reflect(d,ripple);
   float sparkle=pow(sat(dot(r,sun)),151.);
   float shallow=pow(1.-sat(dot(-d,ripple)),3.7);
   vec3 reflectedSky=airColor(r)*(.352+.37*daylight);
   base*=1.-wet*.34;
   spec+=lightTint*sparkle*(.088+.92*wet)+wet*reflectedSky*(.068+.52*shallow);
   float edge=abs(abs(p.x)-29.55);
   float lengthwise=abs(fract((p.y+stripInfo.z)/42.+.5)-.5)*42.;
   float beacon=1./(1.+5.*edge*edge+.129*lengthwise*lengthwise);
   float centre=1./(1.+7.*p.x*p.x+.21*pow(30.*abs(fract(p.y/30.+.5)-.5),2.));
   vec3 spill=vec3(1.,.692,.33)*beacon+vec3(.94,.87,.691)*centre;
   lamp+=spill*(.11+wet*1.43)*(1.-daylight);
   if(taxi>.5){
     float lit=length(vec2(p.x-232.,(fract((p.y+stripInfo.z*.45)/110.+.5)-.5)*110.));
     lamp+=vec3(.83,.601,.325)*(1.-daylight)*.56*exp(-.055*lit);
   }
 }else{
   vec2 p=abs(n.y)>.45?local.xz:vec2(local.x+local.z,local.y);
   float joint=min(abs(fract(p.x/5.)-.5),abs(fract(p.y/6.)-.5));
   base*=.864+.119*noise2(p*.276)+.103*noise2(p*2.1);
   base*=1.-.176*(1.-smoothstep(.002,.017,joint))*(1.-smoothstep(185.,544.,dist));
 }
 float diffuse=max(0.,dot(n,lightDir));
 float sunlight=terrainShade(point)*cloudShadow(point)*district(point+n*1.26);
 vec3 color=base*((ambient+lightTint*diffuse*sunlight)*shadow(point)+landingLight(point)*1.39);
 color+=lamp+spec+fireLight(point);
 if(tint.a< -1.5 && tint.a> -2.5)color+=base*(1.-daylight)*.217;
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
varying float localUp;
varying vec4 tint;
void main(){
 point=(modelMatrix*vec4(position,1.)).xyz;
 N=normalize(mat3(modelMatrix)*normal);tint=paint;
 local=position;localUp=normal.y;
 gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
}`;
const metalFrag =
  common +
  `
uniform float airframeSurface,aircraftType;
varying vec3 point,N,local;
varying float localUp;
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
 vec3 pigment=tint.rgb;
 float exterior=airframeSurface;
 if(exterior>.5){
   vec3 a=abs(local);
   // Curved body frames, chord-wise ribs, service panels and fasteners.
   float span=aircraftType<.5?.7:aircraftType<1.5?1.54:.78;
   float wing=smoothstep(.54,.89,abs(localUp))*smoothstep(.59,1.7,a.x/span);
   vec2 panel=mix(vec2(local.z,local.x*.7+local.y),vec2(a.x,local.z-.254*a.x),wing)/span;
   panel.y*=.82;
   vec2 delta=abs(fract(panel+.5)-.5),soft=max(vec2(.002),fwidth(panel));
   vec2 seam=(1.-smoothstep(vec2(.001),soft+.006,delta))*(1.-smoothstep(vec2(.047),vec2(.206),soft));
   float rows=1.-smoothstep(.006,.021+soft.x,abs(delta.x-.023));
   float rivet=(1.-smoothstep(.033,.174,abs(fract(panel.y*17.)-.5)))*rows*(1.-smoothstep(.016,.064,soft.y));
   float rib=1.-smoothstep(.001,.025+soft.x,delta.x);
   float ao=smoothstep(.13,1.03,length(local.xy)/span+.74*localUp);
   pigment*=.94+.035*ao-.117*max(seam.x,seam.y)-.214*rivet-.031*rib;
   pigment*=1.+.019*(noise2(floor(panel)*3.1)-.5);
 }
 vec3 col=pigment*(ambient*(1.03+.24*n.y)+(.116+.77*light)*lightTint*sh);
 if(exterior>.5) {
    float reflected=pow(sat(dot(r,lightDir)),212.);
    col+=lightTint*reflected*.24*sh;
    col+=env*(.045+fres*.083)*gloss;
    col*=.95+.05*cloudShadow(point);
 }
 col*=1.+micro*.031;
 col+=fireLight(point)*.66;
 col+=lightTint*gloss*sh*(spec*1.18+pow(sat(dot(r,lightDir)),8.)*.16);
 col=mix(col,env*(.7+metallic*.46),sat((.09+.62*fres)*gloss+.52*metallic));
 col=min(col,vec3(.69))+.25*(1.-exp(-max(col-.69,vec3(0.))*3.55));col+=mix(skyTop,lightTint,.48)*fres*.087*daylight;
 if(tint.a<0.)col=tint.rgb;
 gl_FragColor=vec4(col,1.);
}`;
// Separable light diffusion on quarter-resolution highlights. Never sample the
// render target being written. Low skips the two passes.
const diffuseLight = `
uniform sampler2D source;
uniform vec2 direction;
uniform float cut;
varying vec2 st;
vec3 extract(vec2 d){
 vec3 c=texture2D(source,st+d).rgb;
 float w=dot(c,vec3(.28,.56,.16));
 return c*mix(1.,smoothstep(.64,.96,w),cut);
}
void main(){
 vec3 c=extract(vec2(0.))*.227;
 for(int i=1;i<=3;i++){
  float s=float(i);
  float g=i==1?.221:i==2?.117:.0485;
  vec2 p=direction*(s*1.96-1.);
  c+=(extract(p)+extract(-p))*g;
 }
 gl_FragColor=vec4(c,1.);
}`;
const finishFrag = `
uniform sampler2D frameMap,bloomMap,skyMap;
uniform vec2 screenSize,viewScale,viewCentre;
uniform mat3 throughGlass;
uniform vec3 solarSpot;
uniform vec4 windowState;
uniform float rain,clockTime,detail,underCloud,fade,daylight,dusk,wetGlass,wiper;
varying vec2 st;
float hash(vec2 x){vec3 t=fract(x.xyx*vec3(.1031,.103,.0973));t+=dot(t,t.yzx+33.33);return fract((t.x+t.y)*t.z);}
vec3 readColor(vec2 uv){return texture2D(frameMap,uv).rgb;}
float lum(vec3 v){return dot(vec3(.261,.61,.129),v);}
// A curved bead bends the scene behind it. Each cell gets its own start time,
// radius, release speed and stem. Flow interpolates from gravity to slipstream.
vec3 beads(vec2 p,float scale,float t,float speed,float wet){
 vec2 q=p*scale;
 float elong=1.+speed*1.94;
 q.y/=elong;
 vec2 cell=floor(q);
 float rnd=hash(cell);
 float born=fract(t*(.24+rnd*.21)+rnd*11.);
 float age=smoothstep(.01,.21,born)*(1.-smoothstep(.75,1.,born));
 float radius=(.044+.122*rnd)*age;
 vec2 a=fract(q)-.5;
 a.x-=(hash(cell+.31)-.5)*.59;
 a.y+=(born-.51)*(.36+.22*rnd);
 float r=length(a);
 float mask=smoothstep(.04,.44,wet)*step(1.-wet*.89,rnd)*(1.-smoothstep(radius*.65,radius+.012,r));
 float shine=pow(max(0.,1.-length((a-vec2(-.031,.045))*21.)),3.);
 return vec3(a*.042,.38*shine-.16*a.y)*mask;
}
void main(){
 vec2 pix=1./screenSize;
 vec2 uv=st;
 float glint=0.;
 float speed=windowState.x;
 float damp=wetGlass*underCloud;
 float rainMask=1.;
 if(damp>.001&&windowState.y>.5){
   vec3 ray=throughGlass*vec3(((st+viewCentre)*2.-1.)*viewScale,-1.);
   vec2 p=ray.xy/max(.04,-ray.z);
   // Coordinates on the windscreen, including when looking around or banking.
   float jet=step(2.5,windowState.y),lark=1.-step(1.5,windowState.y);
   vec2 pos=p*(1.285-.18*lark);
   float lim=mix(.745,.39,lark);
   float mask=(1.-smoothstep(lim-.018,lim+.015,abs(pos.x)))*smoothstep(-.189,-.15,pos.y)*
              (1.-smoothstep(.559-.26*lark,.59-.26*lark,pos.y));
   if(jet>.5)mask=smoothstep(-.211,-.16,p.y)*(1.-smoothstep(.507,.553,length(p*vec2(1.,.94))));
   rainMask=mask;
   if(mask>.001){
     float wet=damp;
     if(wiper>.001){
       vec2 arm=vec2(.69-abs(pos.x),pos.y+.179);
       float ang=atan(arm.y,arm.x);
       if(length(arm)<.609&&ang>0.&&ang<1.33){
         float sweep=acos(clamp(1.-2.*ang/1.33,-1.,1.));
         float diff=min(mod(clockTime*4.4-sweep,6.28318),mod(clockTime*4.4+sweep,6.28318));
         wet*=mix(1.,smoothstep(.24,5.,diff),wiper);
       }
     }
     float flow=clockTime;
     vec2 bent=pos+vec2(-.13*pos.y*windowState.z-.09*pos.x*speed,0.);
     vec3 bead=beads(bent,49.,flow*.91,0.,wet*.79);
     float direction=.1-.64*speed;
     bent.y+=flow*direction;
     bead+=beads(bent,20.,flow*.79,speed,wet);
     bead+=beads(bent*1.39+1.76,13.,flow*1.21,speed,wet*.72);
     uv+=bead.xy*mask;
     glint+=mask*bead.z;
   }
 }
 vec3 c=readColor(uv);
 if(detail>.2){
  vec3 a=readColor(uv+vec2(pix.x,0.)),b=readColor(uv-vec2(pix.x,0.));
  vec3 d=readColor(uv+vec2(0.,pix.y)),e=readColor(uv-vec2(0.,pix.y));
  vec3 avg=(a+b+d+e)*.25;
  float edge=length(max(max(a,b),max(d,e))-min(min(a,b),min(d,e)));
  c=mix(c,avg,smoothstep(.32,1.02,edge)*.285);
  c+=clamp((c-avg)*.175,vec3(-.025),vec3(.025));
  vec3 bloom=texture2D(bloomMap,uv).rgb;
  c+=bloom*(.135+.24*(1.-daylight))*(1.-c*.61);
 }
 if(solarSpot.z>.001){
   vec2 delta=(st-solarSpot.xy)*vec2(screenSize.x/screenSize.y,1.);
   float radius=length(delta);
   float visibility=smoothstep(.647,.98,lum(readColor(solarSpot.xy)))*(1.-texture2D(skyMap,solarSpot.xy).a);
   float flare=solarSpot.z*visibility;
   c+=vec3(1.,.684,.355)*flare*(.118*exp(-radius*3.)+.19*exp(-radius*24.));
   if(detail>.46){
     vec2 a=(st-.5)+(solarSpot.xy-.5)*.57;
     c+=vec3(.07,.151,.169)*flare*(1.-smoothstep(.034,.088,length(a)))*.25;
   }
 }
 if(damp>.001){
   vec2 p=st-.5;
   p.x-=p.y*.14;
   float lens=length(p);
   p=windowState.y>.5?p/(1.+.37*speed*lens):p;
   p=(p+vec2(-.154,1.)*clockTime*(1.29+speed*.21))*vec2(377.,17.);
   p.x+=p.y*3.41;
   float drop=step(.957,hash(floor(p)))*(1.-smoothstep(0.,.414,abs(fract(p.x)-.5)))*(1.-smoothstep(0.,.48,abs(fract(p.y)-.5)));
   c+=drop*damp*.137*rainMask;
 }
 c+=glint;
 // Soft contrast curve with a warm shoulder and cooler shadows.
 c=max(c,vec3(0.));
 float y=lum(c);
 c=mix(vec3(y),c,1.025+.074*dusk);
 c+=.32*c*(c-.455)*(1.-c);
 c+=vec3(.002,.007,.018)*daylight*(1.-smoothstep(.10,.53,y));
 c*=1.032-.33*dot(st-.5,st-.5);
 c+=(hash(gl_FragCoord.xy)-.5)/285.;
 gl_FragColor=vec4(c*fade,1.);
}`;
