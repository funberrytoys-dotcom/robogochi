// Rig profiles: which bones play which part, and the character of the motion.
// Bone names come from the Tripo auto-rig (sanitised by three: "tripo::Root" -> "tripoRoot").

export const KOCHKAR_ELDER={
  id:'kochkar-elder',
  name:'Кочкарь',
  avatar:'avatar-elder.webp',
  scale:3.55,            // world size of the model
  navRadius:1.11,        // clearance on the island grid
  // The auto-rig hung both shoulder blades on the neck; the chest is their real parent.
  reparent:[['bone_12','bone_8'],['bone_16','bone_8']],
  root:'tripo::Root',
  hips:'tripo::Spine_0',
  spine:['tripo::Spine_1','bone_8'],
  neck:['tripo::Head_0','tripo::Head_1'],
  head:'tripo::Head_2',
  jaw:'Jaw_Kochkar',
  mouth:'Muzzle_FireSocket',
  tail:['bone_2','tripo::Tail_0','tripo::Tail_1','tripo::Tail_2','tripo::Tail_3'],
  legs:{
    LF:{side:1,front:true,scap:'bone_16',upper:'tripo::0_Left_Limb_0',mid:'tripo::0_Left_Limb_1',foot:'tripo::0_Left_Limb_2'},
    RF:{side:-1,front:true,scap:'bone_12',upper:'tripo::0_Right_Limb_0',mid:'tripo::0_Right_Limb_1',foot:'tripo::0_Right_Limb_2'},
    // Hind legs are skinned to two parallel chains; both are driven together.
    // tripo::1_Left_Limb_3 also holds belly vertices, so it only gets a fraction of the motion.
    LH:{side:1,front:false,upper:'tripo::1_Left_Limb_0',mid:'tripo::1_Left_Limb_1',hock:'tripo::1_Left_Limb_2',foot:'tripo::1_Left_Limb_3',footScale:.35,
        aux:['bone_50','bone_51','bone_52','bone_53']},
    RH:{side:-1,front:false,upper:'tripo::1_Right_Limb_0',mid:'tripo::1_Right_Limb_1',hock:'tripo::1_Right_Limb_2',foot:'tripo::1_Right_Limb_3',toe:'tripo::1_Right_Limb_4',
        aux:['tripo::Spine_3','bone_47','bone_48',null]}
  },
  wings:{
    L:{side:1,sh:'bone_29',el:'bone_30',wr:'bone_31',fingers:[['bone_32',1],['bone_33',2],['bone_34',1],['bone_35',1],['bone_36',2]]},
    R:{side:-1,sh:'bone_20',el:'bone_21',wr:'bone_22',fingers:[['bone_23',1],['bone_24',2],['bone_25',1],['bone_26',2],['bone_27',1],['bone_28',2]]}
  },
  // Invisible spheres for touch (bone, radius in model units).
  hitSpheres:[['tripo::Spine_0',.2],['tripo::Spine_1',.21],['bone_8',.2],['tripo::Head_0',.13],['tripo::Head_2',.15],['tripo::Tail_0',.1],['tripo::Tail_2',.08]],
  motion:{
    walkSpeed:.55,       // world units / s for a full stride amplitude
    stride:.88,          // world distance per gait cycle
    gaitAmp:1,
    bob:.012,            // model units of body bob per step
    breathRate:.23,      // Hz
    breath:1.2,          // degrees
    tailSway:3.2,
    jawMax:32,
    lieDrop:.095,        // model units the body sinks when lying down
    crouchDrop:.035,
    heavy:1              // 1 = slow massive turns
  },
  // Wing poses relative to the bind pose (which has the wings raised in a V).
  wingPose:{
    fold:{sh:[-6,46,-42],el:[0,0,18],wr:[0,0,-10],fingers:.4},
    spread:{sh:[-38,6,-46],el:[0,-14,-4],wr:[0,-28,0],fingers:.7}
  }
};
