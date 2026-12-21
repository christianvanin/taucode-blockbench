import {test} from 'node:test';
import assert from 'node:assert/strict';
import {auditModel} from './lib/geometry-auditor.js';

function pair(){
  return {
    elements:['a','b'].map(uuid=>({uuid,from:[4,0,0],to:[5,1,1],faces:{}})),
    outliner:['a','b'].map(uuid=>({uuid:'g'+uuid,origin:[0,0,0],children:[uuid]}))
  };
}
test('detect overlap and repair flat boxes',()=>{
  const m=pair();
  assert.equal(auditModel(m,{fix:true}).fixedCoplanar,6);
  assert.equal(auditModel(m).zFighting,0);
});
test('ignore opposing adjacent faces',()=>{
  const m=pair();
  Object.assign(m.elements[1],{from:[5,0,0],to:[6,1,1]});
  assert.equal(auditModel(m).zFighting,0);
});
test('parent rotations separate the same local coordinates',()=>{
  for(const angle of [15,90,180]){
    const m=pair();
    m.outliner[1].rotation=[0,angle,0];
    assert.equal(auditModel(m).zFighting,0);
  }
});
test('nested pivots and separate group metadata preserve real overlaps',()=>{
  const m=pair();
  m.groups=[{uuid:'gb',origin:[2,0,0],rotation:[0,47,0]}];
  m.outliner[1]={origin:[2,0,0],rotation:[0,-47,0],children:[m.outliner[1]]};
  const before=structuredClone(m);
  assert.equal(auditModel(m,{fix:true}).zFighting,6);
  assert.deepEqual(m,before);
});
test('rotated faces with different local axes, and disabled faces',()=>{
  const m=pair();
  Object.assign(m.elements[1],{origin:[4.5,.5,.5],rotation:[0,90,0]});
  assert.equal(auditModel(m).zFighting,6);
  m.elements[0].faces.east={texture:null};
  assert.equal(auditModel(m).zFighting,5);
});
test('nonparallel in-plane edges retain coplanar intersections',()=>{
  const m=pair();
  Object.assign(m.outliner[1],{origin:[4.5,.5,.5],rotation:[0,45,0]});
  assert.equal(auditModel(m).zFighting,2);
});
