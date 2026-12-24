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
test('audits mesh-to-mesh coplanar Z-fighting, duplicate faces, and prunes orphan vertices',()=>{
  const m={
    elements:[
      {
        uuid:'m1',name:'panel_a',type:'mesh',origin:[0,0,0],rotation:[0,0,0],
        vertices:{v0:[0,0,0],v1:[4,0,0],v2:[4,4,0],v3:[0,4,0],orphan:[9,9,9]},
        faces:{
          f0:{vertices:['v0','v1','v2','v3'],uv:{v0:[0,0],v1:[4,0],v2:[4,4],v3:[0,4]},texture:0},
          f1:{vertices:['v0','v1','v2','v3'],uv:{v0:[0,0],v1:[4,0],v2:[4,4],v3:[0,4]},texture:0},
        }
      },
      {
        uuid:'m2',name:'panel_b',type:'mesh',origin:[0,0,0],rotation:[0,0,0],
        vertices:{a:[1,1,0],b:[5,1,0],c:[5,5,0],d:[1,5,0]},
        faces:{f0:{vertices:['a','b','c','d'],uv:{a:[0,0],b:[4,0],c:[4,4],d:[0,4]},texture:0}}
      }
    ],
    outliner:['m1','m2']
  };
  const r=auditModel(m,{fix:true});
  assert.equal(r.clean,false);
  assert.ok(r.meshZFighting>0);
  assert.equal(r.duplicateMeshFaces,1);
  assert.equal(r.orphanVertices,1);
  assert.equal(r.prunedOrphanVertices,1);
  assert.equal('orphan' in m.elements[0].vertices,false);
  assert.equal(r.coplanarPairs.length,1);
  assert.equal(r.coplanarPairs[0].a,'panel_a');
  assert.equal(r.coplanarPairs[0].b,'panel_b');
});
