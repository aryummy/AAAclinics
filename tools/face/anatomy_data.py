"""Where every structure sits, on the side of the face Dr. Akef draws on.
Muscle, tendon and gland positions follow published measurements (research/anatomy-sources.md). The eight ligament lines follow his films.
Points are (degrees around the head's vertical axis, height); one unit is about 1 cm. Face midline = 0, ear about -80.
depth = cm below the skin, or a function of (degrees, height) where a structure dives. tendon = (share of the length that is tendon at the origin, at the insertion)."""
ramp=lambda x,a,b: min(1,max(0,(x-a)/(b-a)))
# fibres run along each guide line; the muscle is the sheet between the guides
MUSCLES=[
 dict(id='buccinator',depth=.80,bulge=.06,tendon=(.06,0),fray=(.0,.04),guides=[[(-39,-1.6),(-28.5,-2.15),(-17,-3.4)],[(-38,-3.1),(-28,-3.3),(-17,-3.7)],[(-37,-4.6),(-28,-4.45),(-17,-4.0)]]),
 dict(id='temporalis',depth=.62,bulge=.20,tendon=(0,.36),fray=(.03,0),guides=[[(-35.8,5.3),(-39.5,3.6),(-43.2,1.1)],[(-39.8,7.2),(-43,4.6),(-45.4,1.0)],[(-50,8.45),(-49.5,5.2),(-47.8,1.0)],[(-66,8.4),(-60,5.2),(-50.6,1.0)],[(-80,7.8),(-68,4.9),(-52,1.05)],[(-92,5.2),(-76,3.3),(-62,1.95),(-53.5,1.05)]]),
 dict(id='masseter-deep',depth=.66,bulge=.10,tendon=(.12,.06),fray=(0,0),guides=[[(-50,.95),(-49.5,-.6),(-49,-1.9)],[(-57,.95),(-55,-.5),(-53,-1.9)],[(-64,1.0),(-60.5,-.4),(-57,-1.8)]]),
 # the white sheet ends in three pointed slips, with red muscle between them
 dict(id='masseter',depth=.52,bulge=.20,tendon=(.30,0),slips=[(-38.4,.74),(-44.4,.72),(-50.4,.70)],fray=(0,0),guides=[[(-33,0),(-35.2,-2.2),(-35.4,-5.5)],[(-40.5,.6),(-42.2,-2.1),(-42.8,-5.35)],[(-47.5,.85),(-49.2,-2.0),(-49.6,-4.9)],[(-53,.9),(-55,-1.6),(-55.2,-3.9)]]),
 dict(id='sternocleidomastoid',depth=.50,bulge=.30,tendon=(.16,.05),fray=(0,0),guides=[[(-84,-2.4),(-66,-5.6),(-47,-8.6),(-28,-12.6)],[(-94,-2.6),(-76,-6.3),(-58,-9.4),(-38,-12.9)],[(-106,-3.2),(-90,-7),(-72,-10.2),(-52,-13)]]),
 dict(id='levator-anguli-oris',depth=.60,bulge=.06,tendon=(.08,0),fray=(0,.04),guides=[[(-11.4,-.2),(-13.6,-1.9),(-16.3,-3.7)],[(-19.6,-.3),(-20,-1.9),(-18.3,-3.75)]]),
 dict(id='corrugator',depth=.52,bulge=.06,tendon=(.08,0),fray=(0,.3),guides=[[(-4.0,4.4),(-10.4,4.85),(-17.6,5.6)],[(-4.4,5.15),(-10.6,6.0),(-18,6.3)]]),
 dict(id='mentalis',depth=.42,bulge=.12,tendon=(.06,0),fray=(0,.2),guides=[[(-1.2,-4.9),(-1.4,-5.6),(-1.6,-6.5)],[(-4.2,-4.9),(-5.2,-5.6),(-6.4,-6.4)]]),
 dict(id='depressor-labii',depth=.40,bulge=.07,tendon=(.04,0),fray=(0,.18),guides=[[(-6.6,-6.7),(-4.8,-5.6),(-2.6,-4.6)],[(-18.0,-6.35),(-15.0,-5.4),(-11.2,-4.4)]]),
 dict(id='orbicularis-oris',depth=.30,bulge=.10,tendon=(0,0),ring=dict(c=(0,-3.2),inner=(13.2,13.2,.75,.95),outer=(17.2,17.2,1.95,1.85))),
 dict(id='levator-labii',depth=.40,bulge=.08,tendon=(.08,0),fray=(0,.16),guides=[[(-10.2,1.15),(-8.8,-.4),(-7.0,-1.95)],[(-16,.95),(-13.8,-.5),(-11.2,-2.05)],[(-22,.8),(-19.2,-.65),(-15.4,-2.15)]]),
 dict(id='levator-alaeque',depth=.24,bulge=.05,tendon=(.06,0),fray=(0,.16),guides=[[(-6.0,3.0),(-6.8,1.5),(-8.0,0),(-8.4,-1.5)],[(-7.7,3.0),(-9.8,1.5),(-11.6,0),(-12.9,-1.75)]]),
 dict(id='nasalis',depth=.16,bulge=.04,tendon=(.04,.3),fray=(0,.1),guides=[[(-9.8,.2),(-6.6,1.5),(-1,2.3)],[(-10.2,-.5),(-6.8,.5),(-1,1.2)]]),
 dict(id='procerus',depth=.20,bulge=.05,tendon=(.12,0),fray=(0,.25),guides=[[(-.4,3.3),(-.5,4.7),(-.6,6.4)],[(-4.2,3.3),(-5.8,4.7),(-7.4,6.3)]]),
 dict(id='frontalis',depth=.34,bulge=.07,tendon=(.10,0),fray=(.05,.05),guides=[[(-2.2,11.4),(-2.5,7.8),(-3.2,4.4)],[(-7.5,12.0),(-7.4,8.2),(-8,4.6)],[(-13,12.2),(-13.4,8.3),(-13.5,5.0)],[(-25.5,11.7),(-25,8.2),(-24,5.45)],[(-35,10.6),(-32.4,7.9),(-29,5.5)],[(-45,9.0),(-40.3,7.7),(-34,5.45)]]),
 dict(id='zygomaticus-minor',depth=.33,bulge=.08,tendon=(0,0),fray=(0,.10),guides=[[(-28.4,1.1),(-20.8,0),(-13.2,-1.55)],[(-31.6,.75),(-23.2,-.65),(-14.6,-2.1)]]),
 dict(id='zygomaticus-major',depth=.35,bulge=.14,tendon=(.04,0),fray=(0,.04),guides=[[(-34.6,1.3),(-25.9,-1.05),(-16.6,-3.55)],[(-38.4,1.1),(-29.4,-1.7),(-17.8,-4.05)]]),
 dict(id='depressor-anguli',depth=.28,bulge=.08,tendon=(0,0),fray=(.04,.05),guides=[[(-8.2,-6.8),(-13.2,-5.3),(-16.9,-3.55)],[(-16,-6.7),(-17.2,-5.25),(-17.7,-3.5)],[(-24.6,-6.45),(-20.6,-5.1),(-18.5,-3.55)]]),
 # lies over the chewing muscle, then passes under the muscle that pulls the mouth corner down
 dict(id='platysma',depth=lambda t,y:.26+.16*ramp(t,-32,-25),bulge=.03,tendon=(0,0),fray=(0,.05),guides=[[(-12,-12),(-12.5,-9),(-14.5,-6.5)],[(-28,-12),(-27,-8.4),(-24,-6.0),(-17.5,-4.6)],[(-44,-12),(-41,-8),(-33,-5.6),(-19,-4.2)],[(-60,-11.8),(-54,-8),(-44,-5.4),(-30,-4.3),(-19,-3.95)],[(-74,-11),(-64,-7.6),(-52,-4.9),(-36,-3.85),(-19.2,-3.75)]]),
 dict(id='risorius',depth=.25,bulge=.04,tendon=(0,0),fray=(.22,.04),guides=[[(-41,-3.3),(-29,-3.42),(-17.2,-3.6)],[(-42,-4.15),(-30,-3.95),(-17.2,-3.85)]]),
 dict(id='orbicularis-oculi',depth=.20,bulge=.06,tendon=(0,0),feather=.14,ring=dict(c=(-17.4,3.15),inner=(8.6,8.1,.52,.42),outer=(26.1,12.1,3.15,2.95))),
]
# tendons and sheets of dense tissue that a viewer sees as ivory bands
TENDONS=[
 dict(id='galea',depth=.36,bulge=.02,guides=[[(-3,13.2),(-2.6,11.2)],[(-20,13.2),(-19,11.8)],[(-38,12.6),(-36,10.3)],[(-56,11.2),(-50,8.7)],[(-72,10.6),(-66,8.6)]]),
 dict(id='medial-canthal',depth=.10,bulge=.03,guides=[[(-5.6,3.44),(-7.6,3.38),(-9.5,3.26)],[(-5.6,2.98),(-7.6,3.02),(-9.5,3.12)]]),
 dict(id='lateral-canthal',depth=.34,bulge=.03,guides=[[(-25.5,3.36),(-28,3.42),(-30.2,3.5)],[(-25.5,3.12),(-28,3.14),(-30.2,3.2)]]),
 # the duct of the gland: a smooth white tube that crosses the chewing muscle, then dives through the fat of the cheek
 dict(id='parotid-duct',depth=lambda t,y:.30+.52*ramp(t,-34.4,-31.8),bulge=.12,guides=[[(-53,-.22),(-45,-.28),(-39.2,-.63),(-35.3,-1.2),(-33,-1.65),(-31.4,-2.05)],[(-53,-.46),(-45,-.52),(-39.6,-.88),(-35.9,-1.42),(-33.8,-1.85),(-32.2,-2.2)]]),
]
# cheekbone and arch, covered by periosteum: the temple tendon passes beneath it, the chewing muscle hangs from it
BONES=[
 dict(id='zygoma',depth=.50,bulge=.13,guides=[[(-27,2.3),(-35,2.2),(-41,1.75),(-50,1.6),(-60,1.65),(-74,1.8)],[(-26,.75),(-33,.35),(-40,.45),(-50,.8),(-60,.88),(-74,1.0)]]),
 dict(id='frontal-process',depth=.50,bulge=.10,guides=[[(-31.5,5.2),(-32.5,3.6),(-30,1.6)],[(-37,5.0),(-38,3.4),(-40,1.3)]]),
 # the ridge at the edge of the temple, pale and smooth between the two muscles
 dict(id='temporal-line',depth=.58,bulge=.04,guides=[[(-29,5.0),(-35,7.6),(-40,9.9)],[(-41,4.6),(-45,7.2),(-54,9.4)]]),
]
PAROTID=dict(depth=.28,outline=[(-50.5,.75),(-63,.8),(-64.5,-1.0),(-67.5,-2.2),(-66,-4.3),(-60,-4.6),(-53.5,-3.2),(-51,-1.5)])
# the eight lines from the films. dir = which way the fibres lean as they rise to the skin, len in cm
LIGS=[
 dict(id='upper',label='Upper face',paths=[dict(p=[(-33.4,5.4),(-36.5,6.6),(-40.5,7.75),(-45,8.9)],style='sheet',width=[1.5,1.0,.42,.30])]),
 dict(id='eye-side',label='Side of the eye',paths=[
  dict(p=[(-34.3,5.0),(-35.8,4.1),(-35.9,3.2),(-34.2,2.4)],style='sheet',width=[.34,.69,.69,.40]),
  dict(p=[(-33.0,4.9),(-34.2,4.1),(-34.3,3.2),(-32.8,2.35),(-30.4,1.85)],style='row',gap=.13,n=1,len=(.26,.42),w=.06,dir='out',span=0,hair=0)]),
 dict(id='eye-under',label='Under the eye',paths=[
  dict(p=[(-30,1.65),(-24,1.25),(-18.5,1.1),(-13.6,1.3),(-10.9,1.8)],style='sheet',width=[.20,.16,.12,.14,.18]),
  dict(p=[(-30,1.62),(-24.5,1.24)],style='row',gap=.09,n=1,len=(.2,.3),w=.06,dir=(-.12,-1),span=0,hair=0),
  dict(p=[(-24.3,1.24),(-18.5,1.08),(-15.5,1.14)],style='row',gap=.11,n=1,len=(.34,.48),w=.045,dir=(0,-1),span=0,hair=0),
  dict(p=[(-15.2,1.15),(-13.6,1.28),(-10.9,1.78)],style='row',gap=.09,n=1,len=(.15,.25),w=.06,dir=(.1,-1),span=0,hair=0)]),
 dict(id='eye-cheek',label='Under the eye to the cheek',paths=[
  dict(p=[(-11.5,1.75),(-14.5,1.35),(-18.5,.6),(-24.5,-.25)],style='row',gap=.30,n=2,len=(.45,.6),w=.13,dir=(.3,-1),span=.16,hair=1),
  dict(p=[(-30.5,.40),(-34,.26)],style='row',gap=.26,n=1,len=(.8,1.0),w=.26,dir=(.45,-.9),span=0,hair=1),
  dict(p=[(-39.3,.50),(-42,.56),(-44.8,.64)],style='row',gap=.21,n=1,len=(1.15,1.4),w=.46,dir=(.82,-.8),span=0,hair=1),
  dict(p=[(-47,.68),(-50,.78),(-54,.83)],style='row',gap=.18,n=1,len=(.4,.6),w=.13,dir=(.5,-1),span=0,hair=0)]),
 dict(id='middle',label='Middle of the face',paths=[
  dict(p=[(-35.7,-2.15),(-36.2,-2.75)],style='row',gap=.20,n=1,len=(.8,1.0),w=.32,dir=(1,-.2),span=0,hair=1),
  dict(p=[(-36.2,-3.1),(-36.4,-3.55)],style='row',gap=.24,n=1,len=(.7,.85),w=.09,dir=(1,-.15),span=0,hair=0),
  dict(p=[(-36.3,-3.85),(-36.6,-4.4)],style='row',gap=.20,n=1,len=(.9,1.1),w=.27,dir=(1,-.1),span=0,hair=1)]),
 dict(id='mouth',label='Corner of the mouth',paths=[dict(p=[(-14.4,-3.9),(-15.2,-4.6),(-16.3,-5.5)],style='row',gap=.13,n=1,len=(.18,.32),w=.05,dir=(1,.2),span=0,hair=0)]),
 dict(id='jawline',label='Jawline',paths=[
  dict(p=[(-16.5,-5.5),(-21,-5.45),(-27,-5.15)],style='row',gap=.17,n=1,len=(.46,.64),w=.24,dir=(.1,-1),span=0,hair=0),
  dict(p=[(-17.2,-5.78),(-21.5,-5.72),(-27,-5.42)],style='row',gap=.18,n=1,len=(.44,.62),w=.22,dir=(.1,-1),span=0,hair=0),
  dict(p=[(-27.5,-5.55),(-33,-5.15),(-39,-4.75),(-46,-4.25)],style='sheet',width=[.16,.10,.08,.10])]),
 dict(id='jaw-angle',label='Jaw angle',paths=[dict(p=[(-62,-2.2),(-55,-2.9),(-52,-3.5),(-48,-4.1)],style='sheet',width=[.5,.85,.95,.6])]),
]
# skin stays over the nose, the lids and the lips
WINDOW=[(-5.2,8.4),(-8,9.5),(-18,10.1),(-34,9.6),(-48,8.5),(-60,6.6),(-65.5,3.8),(-66,.8),(-65.5,-2.2),(-59,-5.0),(-53,-7.2),(-46,-8.5),(-40,-8.2),(-32,-6.9),(-24,-6.3),(-14,-6.1),(-5,-5.95),(-4.4,-5.0),(-12,-4.6),(-16.2,-3.3),(-13.6,-1.95),(-13.6,-.9),(-13,.2),(-10.2,1.25),(-6.4,2.4),(-5,3.6),(-4.8,5)]
ISLANDS=[[(-9.6,3.15),(-12.2,3.82),(-17.0,4.12),(-22.6,3.86),(-26.6,3.32),(-23,2.74),(-17,2.48),(-12.2,2.66)]]
# yellow fat fills the spaces between the cheek muscles
FAT=[(-41,1.6),(-52,.8),(-63,-4.6),(-48,-5.6),(-30,-6.2),(-17,-5.6),(-15.5,-3),(-11,-1.4),(-12,1.0),(-24,1.8)]
