/* The two directions that were not chosen, kept so the comparison can be re-run. */
(function () {
  const C = window.Churnaut, M = C.optics.materials;
  /* Nubuck: brushed suede. Nap direction follows the slope, so strokes leave tracks of tone. */
  M.nubuck = `
vec3 material(S s){
  float n1=vn(s.p*vec2(1.7,.55)*uDpr*.6),n2=vn(s.p*uDpr*1.1+4.);
  vec3 N=normalize(s.N+vec3(n1-.5,n2-.5,0.)*.42);
  float nap=dot(normalize(s.Nb.xy*3.+vec2(.25,.6)),s.l2);
  float nl=max(dot(N,s.L),0.);float sheen=pow(1.-max(dot(N,normalize(s.L+vec3(0.,0.,.4))),0.),2.);
  vec3 c=uBody*(.26*s.ao+.95*s.at*nl*mix(.3,1.,s.sh))*(1.+.20*nap)+uTrans*sheen*.55*s.at*s.sh;
  c*=.86+.28*n1*n2+.06;
  vec3 ink=uInk*(.6+.6*nl*s.at)*(.85+.3*n2);
  return shoulder(mix(c,ink,s.ink*.94));
}`;
  /* Blind emboss: heavy cotton paper under a raking lamp. All shadow, no colour. */
  M.emboss = `
vec3 material(S s){
  float f=vn(s.p*uDpr*.18)*.5+vn(s.p*uDpr*.5)*.3+vn(s.p*vec2(.03,.4)*uDpr)*.2;
  vec3 N=normalize(s.N*vec3(1.5,1.5,1.)+vec3(f-.5,f-.5,0.)*.16);
  float nl=max(dot(N,s.L),0.);
  vec3 c=uBody*(.42*s.ao+.86*s.at*nl*mix(.38,1.,s.sh))*(.95+.1*f);
  return shoulder(c*mix(1.,.93,s.ink));
}`;
  C.palettes.nubuck = { ground: '#d8d3cb', body: '#4c6b4a', deep: '#22331f', trans: '#c8d39a', ink: '#12180f', card: '#efece4', m: [30, 15, 1.5, 0.02] };
  C.palettes.emboss = { ground: '#dcdedb', body: '#eceae4', deep: '#b9b7b0', trans: '#ffffff', ink: '#1a1a1a', card: '#ffffff', m: [30, 15, 1.5, 0.02] };
  /* Body colours tried for the opal. */
  const T = (n, o) => (C.palettes[n] = Object.assign({}, C.palettes.opal, o));
  T('sea', { ground: '#eaeeea', body: '#8cc4b0', deep: '#1f6a5c', trans: '#ffb055', ink: '#0c211d' });
  T('cobalt', { ground: '#e9ebee', body: '#4f7ff0', deep: '#1c3bb0', trans: '#ffb27a', ink: '#0a1030' });
  T('smoke', { ground: '#dfe0de', body: '#5c6670', deep: '#232a31', trans: '#ff9d3c', ink: '#0a0d10', card: '#eceeed' });
  T('lichen', { ground: '#eceee6', body: '#b9c46a', deep: '#5d6f1c', trans: '#fff0a8', ink: '#1a2108' });
})();
