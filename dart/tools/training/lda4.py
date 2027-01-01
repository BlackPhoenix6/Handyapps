# lda4.py S fold|-1 [nur Laden] : gemeinsames Modell und je eines pro Pfeilsorte
import sys,json,glob,base64,numpy as np
S=sys.argv[1];FOLD=int(sys.argv[2]);OUT=sys.argv[3] if len(sys.argv)>3 else 'n';LAM=.03
rng=np.random.default_rng(1);MM=json.load(open(S+'/pxmm4.json'));I={};T={};R={};PX={};E={}
def inv(p,t):
    # Abbildung Bild->Scheibe aus 4 Punkten
    A=[];b=[]
    for(x,y),(u,v) in zip(p,t): A+=[[x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]];b+=[u,v]
    return np.append(np.linalg.solve(np.array(A,float),np.array(b,float)),1).reshape(3,3)
for tag,dr,tf,lg in((0,'raw3','truth3','b3'),(100,'raw','truth2','b2'),(200,'raw4','truth4','b4')):
    L=json.load(open(f'{S}/{dr}/list.json'))
    for k,v in json.load(open(f'{S}/{tf}.json')).items():
        i=int(k);e=L[i]
        if (tag,i) in((0,3),): continue
        g=lambda n:np.frombuffer(open(f'{S}/{dr}/{i}{n}','rb').read(),np.uint8).reshape(e['h'],e['w'],4)[:,:,:3].astype(np.float32)
        p=np.array([[q['x'],q['y']] for q in e['pts']]);H=inv([(-.01,-170),(170,0),(0,170),(-170,0)],p) if 0 else None
        c=g('c');r=g('r');mx=c.max(2)
        # Mitte und Pixel je mm aus den vier Randpunkten (Radius 170)
        cx,cy,z=MM[str(tag+i)]
        b=(slice(int(max(0,cy-120*z)),int(cy+120*z)),slice(int(max(0,cx-120*z)),int(cx+120*z)))
        q=np.percentile(mx[b],90);rr=r.copy()
        for ch in range(3):
            m=r[b][...,ch]>50
            if m.sum()>50: rr[...,ch]*=np.median(c[b][...,ch][m]/r[b][...,ch][m])
        a=np.stack([mx/q,(c[...,0]-c[...,2])/(mx+20),(c[...,0]-c[...,1])/(mx+20),np.minimum(1,np.abs(c-rr).max(2)/60)],2)
        B=np.pad(a,((1,1),(1,1),(0,0)),'edge');a=(B[1:-1,1:-1]*2+B[:-2,1:-1]+B[2:,1:-1]+B[1:-1,:-2]+B[1:-1,2:])/6
        I[tag+i]=a.astype(np.float32);T[tag+i]=v;PX[tag+i]=z;E[tag+i]=e
    for f in glob.glob(f'{S}/{lg}_?.log'):
        for l in open(f):
            if l.startswith('{'): r=json.loads(l);R[tag+r['i']]=r
AL=np.arange(-14,60,2.5);AC=np.arange(-10,10.1,2.);A,C=np.meshgrid(AL,AC,indexing='ij')
def samp(i,x,y,a):
    z=PX[i]/1.7;ch=I[i];x=np.asarray(x,float);y=np.asarray(y,float);ux,uy=np.cos(a)*z,np.sin(a)*z
    X=x[...,None,None]+A*ux-C*uy;Y=y[...,None,None]+A*uy+C*ux;v=ch[np.clip(np.rint(Y),0,ch.shape[0]-1).astype(int),np.clip(np.rint(X),0,ch.shape[1]-1).astype(int)];return v.reshape(*v.shape[:-3],-1)
def grid(i,m,x0,y0,a0,rad,step,da,top=4):
    g=np.arange(-rad,rad+.1,step);X,Y=np.meshgrid(x0+g,y0+g);o=[]
    for d in da:
        s=samp(i,X,Y,a0+d)@m[0]+m[1]
        for k in np.argsort(s.ravel())[-top:]: o.append((float(s.ravel()[k]),float(X.ravel()[k]),float(Y.ravel()[k]),a0+d))
    return sorted(o,reverse=True)
ids=list(T);P={}
for i in ids:
    r=R.get(i,{});v=T[i];a=-np.pi/2
    if r.get('tail') and np.hypot(r['tip'][0]-v[0],r['tip'][1]-v[1])<30: a=np.arctan2(r['tail'][1]-r['tip'][1],r['tail'][0]-r['tip'][0])
    else:       # Achse aus der Veränderung: Richtung mit der meisten Änderung
        q=[(np.mean([I[i][int(np.clip(v[1]+d*np.sin(t),0,I[i].shape[0]-1)),int(np.clip(v[0]+d*np.cos(t),0,I[i].shape[1]-1)),3] for d in range(8,90,2)]),t) for t in np.arange(-2.3,-.8,.03)];a=max(q)[1]
    P[i]=[v[0],v[1],a]
def kupfer(i):
    x,y,a=P[i];z=PX[i]/1.7;s=[I[i][int(np.clip(y+d*z*np.sin(a),0,I[i].shape[0]-1)),int(np.clip(x+d*z*np.cos(a),0,I[i].shape[1]-1)),2] for d in range(14,46,2)];return float(np.median(s))
def solveit(Xp,Xn):
    mp,mn=Xp.mean(0),Xn.mean(0);cv=.5*np.cov(Xp.T)+.5*np.cov(Xn.T);w=np.linalg.solve(cv+LAM*np.eye(len(mp)),mp-mn);b=-w@(mp+mn)/2;sd=(Xp@w+b).std()+1e-9;return w/sd,b/sd
def train(tr,rounds=2):
    Xp=[];Xn=[]
    for i in tr:
        x,y,a=P[i];z=PX[i]/1.7;ux,uy=np.cos(a)*z,np.sin(a)*z
        Xp.append(samp(i,x+rng.normal(0,.7,10),y+rng.normal(0,.7,10),a+rng.normal(0,.03)))
        s=np.array([(s,t) for s in list(range(-24,-3,3))+list(range(4,40,3))+list(range(42,150,5)) for t in(-3,0,3)],float)
        for da in(-.05,.05): Xn.append(samp(i,x+s[:,0]*ux-s[:,1]*uy,y+s[:,0]*uy+s[:,1]*ux,a+da))
        t=rng.uniform(0,2*np.pi,50);q=rng.uniform(5,26,50);Xn.append(samp(i,x+q*np.cos(t),y+q*np.sin(t),a+rng.normal(0,.12)))
        Xn.append(samp(i,rng.uniform(60,600,25),rng.uniform(60,640,25),a+rng.normal(0,.2)))
    Xp=np.concatenate(Xp).astype(np.float64)
    for r in range(rounds):
        m=solveit(Xp,np.concatenate(Xn).astype(np.float64))
        if r<rounds-1:
            for i in tr:
                x,y,a=P[i];z=PX[i]/1.7;ux,uy=np.cos(a)*z,np.sin(a)*z
                h=[q for q in grid(i,m,x,y,a,26,3,(-.15,0,.15),8)]
                sl=np.array([(s,t) for s in range(6,130,3) for t in(-4,0,4)],float);v=samp(i,x+sl[:,0]*ux-sl[:,1]*uy,y+sl[:,0]*uy+sl[:,1]*ux,a)@m[0]+m[1]
                h+=[(v[k],x+sl[k,0]*ux-sl[k,1]*uy,y+sl[k,0]*uy+sl[k,1]*ux,a) for k in np.argsort(v)[-6:]]
                for q in h:
                    if np.hypot(q[1]-x,q[2]-y)>5: Xn.append(np.repeat(samp(i,[q[1]],[q[2]],q[3]),3,0))
    return m[0].astype(np.float32),float(m[1])
K={i:kupfer(i)>.2 for i in ids}
F=lambda i:(ids.index(i)//9 if i<200 else (i-200)//18)%6
def dump(m,name,**kw):
    sc=float(np.abs(m[0]).max()/32000);return dict(na=len(AL),nc=len(AC),scale=sc,bias=m[1],w=base64.b64encode(np.round(m[0]/sc).astype('<i2').tobytes()).decode(),**kw)
if FOLD==-9:
    for i in ids: print(i,round(kupfer(i),3),round(P[i][2],2),end=' | ')
else:
    tr=[i for i in ids if FOLD<0 or F(i)!=FOLD];te=[i for i in ids if FOLD<0 or F(i)==FOLD]
    m=train(tr);o=dump(m,'a',test=te);o['sorten']=[dump(train([i for i in tr if K[i]==k]),'s') for k in(False,True)]
    json.dump(o,open(f'{S}/{OUT}_{FOLD}.json','w'));print(FOLD,len(tr),sum(K[i] for i in tr))
