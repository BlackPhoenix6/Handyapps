import json,sys,glob,numpy as np
S,c=sys.argv[1:3];O=sum((json.load(open(f)) for f in sorted(glob.glob(f'{S}/nb2_{c}_*.json'))),[])
d=lambda a,b:np.hypot(a[0]-b[0],a[1]-b[1]);E=[]
for r in O:
    if not r['old']: continue
    n=r['near'];E.append((d(r['old'],r['true']),d(n[1:3],r['true']),n[0]));print(r['i'],*['%.2f'%x for x in E[-1]],end=' | ')
E=np.array(E);print();
for k,n in((0,'alt'),(1,'neu')): print(n,'Median %.1f'%np.median(E[:,k]),'<=3',(E[:,k]<=3).sum(),'<=5',(E[:,k]<=5).sum(),'<=8',(E[:,k]<=8).sum(),'<=12',(E[:,k]<=12).sum(),'von',len(E))
