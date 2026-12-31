import json,sys,glob,numpy as np,time
S=sys.argv[1];K,N=int(sys.argv[2]),int(sys.argv[3]);NCH=sys.argv[4] if len(sys.argv)>4 else '0123'
use=[int(c) for c in NCH];rng=np.random.default_rng(1)
I={};T={};R={};EE={}
for tag,dr,tf,lg in((0,'raw3','truth3','b3'),(100,'raw','truth2','b2')):
    L=json.load(open(f'{S}/{dr}/list.json'))
    for k,v in json.load(open(f'{S}/{tf}.json')).items():
        i=int(k);e=L[i]
        if (tag,i) in((0,3),): continue
        g=lambda n:np.frombuffer(open(f'{S}/{dr}/{i}{n}','rb').read(),np.uint8).reshape(e['h'],e['w'],4)[:,:,:3].astype(np.float32)
        c=g('c');r=g('r');q=np.percentile(c.max(2)[200:600,100:600],90);mx=c.max(2)
        I[tag+i]=np.stack([mx/q,(c[...,0]-c[...,2])/(mx+20),(c[...,0]-c[...,1])/(mx+20),np.minimum(1,np.abs(c-r).max(2)/60)],2);T[tag+i]=v;EE[tag+i]=e
    for f in glob.glob(f'{S}/{lg}_?.log'):
        for l in open(f):
            if l.startswith('{'): r=json.loads(l);R[tag+r['i']]=r
AL=np.arange(-14,66,2.);AC=np.arange(-9,9.1,1.5);A,C=np.meshgrid(AL,AC,indexing='ij')
def samp(ch,x,y,a):
    ux,uy=np.cos(a),np.sin(a);X=x[...,None,None]+A*ux-C*uy;Y=y[...,None,None]+A*uy+C*ux
    X=np.clip(np.rint(X),0,ch.shape[1]-1).astype(int);Y=np.clip(np.rint(Y),0,ch.shape[0]-1).astype(int)
    return ch[Y,X][...,use]
P={}
for i,v in T.items():
    r=R.get(i,{});a=-np.pi/2
    if r.get('tail') and np.hypot(r['tip'][0]-v[0],r['tip'][1]-v[1])<30: a=np.arctan2(r['tail'][1]-r['tip'][1],r['tail'][0]-r['tip'][0])
    P[i]=[float(v[0]),float(v[1]),a]
def neg(i,n=160):
    x,y,a=P[i];k=n//2;q=[]
    for j in range(k):
        t=rng.uniform(0,2*np.pi);r=rng.uniform(4,26);q.append(samp(I[i],np.array([x+r*np.cos(t)]),np.array([y+r*np.sin(t)]),a+rng.normal(0,.1))[0]);q.append(samp(I[i],np.array([rng.uniform(80,620)]),np.array([rng.uniform(150,680)]),a+rng.normal(0,.2))[0])
    return np.array(q)
def fit(ids):
    pos=np.array([samp(I[i],np.array([P[i][0]+jx]),np.array([P[i][1]+jy]),P[i][2])[0] for i in ids for jx,jy in((0,0),(1,0),(-1,0),(0,1),(0,-1))]);ng=np.concatenate([NEG[i] for i in ids])
    return pos.mean(0),pos.var(0)+.004,ng.mean(0),ng.var(0)+.004
def sc(m,v): mp,vp,mn,vn=m;return (np.clip(-.5*((v-mp)**2/vp+np.log(vp)),-6,9)-np.clip(-.5*((v-mn)**2/vn+np.log(vn)),-6,9)).mean((-1,-2,-3))
def grid(i,m,x0,y0,a0,rad,step,da):
    g=np.arange(-rad,rad+.1,step);X,Y=np.meshgrid(x0+g,y0+g);o=[]
    for d in da:
        s=sc(m,samp(I[i],X,Y,a0+d))
        for k in np.argsort(s.ravel())[-3:]: o.append((float(s.ravel()[k]),float(X.ravel()[k]),float(Y.ravel()[k]),a0+d))
    return sorted(o,reverse=True)
ids=list(P);NEG={i:neg(i) for i in ids}
for it in range(3):
    m=fit(ids)
    for i in ids:
        b=grid(i,m,T[i][0],T[i][1],P[i][2],2,1,np.arange(-.24 if it==0 else -.09,.25 if it==0 else .1,.03))[0];P[i]=[.5*(b[1]+T[i][0]),.5*(b[2]+T[i][1]),b[3]]
    NEG={i:neg(i) for i in ids}
if __name__=='__main__' and K>=0:
    out=[]
    for i in ids[K::N]:
        F=(ids.index(i)//8);m=fit([k for k in ids if ids.index(k)//8!=F]) # Blockweise getrennt (benachbarte Bilder zeigen dieselbe Runde)
        t=R.get(i,{}).get('tip');rec=dict(i=i,true=T[i][:2],old=t)
        if t:
            a=np.arctan2(R[i]['tail'][1]-t[1],R[i]['tail'][0]-t[0]);b=grid(i,m,t[0],t[1],a,24,3,(-.12,0,.12));b=max(grid(i,m,q[1],q[2],q[3],3,1,(-.06,0,.06))[0] for q in b[:3]);rec['near']=b
        out.append(rec)
    json.dump(out,open(f'{S}/nb2_{NCH}_{K}.json','w'))
