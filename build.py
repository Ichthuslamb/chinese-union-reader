"""Rebuild the offline release from the public source archives. Python 3.9+."""
from pathlib import Path
import re,struct,zlib,zipfile,collections,json,subprocess,shutil,hashlib
for record in Path("SHA256SUMS").read_text().splitlines():
    digest,name=record.split()
    assert hashlib.sha256(Path(name).read_bytes()).hexdigest()==digest,name
from collections import defaultdict
out=Path('dist')
out.mkdir(exist_ok=True)
def encode(x):
    return json.dumps(x,ensure_ascii=False,separators=(',',':'))
payload={}
def pack(name,items):
    payload[name]=items

def inline(s):
    s=s.replace('　神','上帝').replace('\\+','\\')
    s=re.sub(r'\\f .*?\\ft (.*?)\\f\*',r'（\1）',s)
    s=re.sub(r'\\(?:ft|qs\*?) *','',s)
    s=s.replace(' ','')
    marks=[];stack={};plain=''
    for item in re.split(r'(\\(?:pn|add)\*?|[（）])',s):
        if item in ('\\pn','\\add'):stack[item]=len(plain)
        elif item in ('\\pn*','\\add*'):
            start=stack.pop(item[:-1])
            if start<len(plain):marks.append([start,len(plain),'p' if item=='\\pn*' else 'a'])
        elif item=='（':
            plain+=item;stack[item]=len(plain)
        elif item=='）':
            if '（' in stack:marks.append([stack.pop('（'),len(plain),'i'])
            plain+=item
        else:plain+=item
    assert '\\' not in plain,plain
    return plain,sorted(marks)

rows={};merged={};index=[]
with zipfile.ZipFile('cmn-cu89s_usfm.zip') as archive:
    for b,file in enumerate(sorted(n for n in archive.namelist() if n.endswith('.usfm')),1):
        chapters=[];index.append(chapters)
        style=heading=''
        for line in archive.read(file).decode().splitlines():
            tag,_,s=line.strip().partition(' ')
            if tag=='\\c':
                c=int(s);chapters.append(0);style='p';heading=''
                assert c==len(chapters)
            elif tag in ('\\d','\\sp','\\ms1','\\s2'):
                heading+=inline(s)[0]
            elif tag=='\\b':style='b'
            elif tag in ('\\p','\\q1','\\m'):
                kind='q' if tag=='\\q1' else 'p'
                if not s:style=('b' if 'b' in style else '')+kind
                else:
                    txt,m=inline(s);offset=len(row[0])
                    row[3].append([offset,kind]);row[0]+=txt
                    row[4].extend([a+offset,z+offset,k] for a,z,k in m)
            elif tag=='\\v':
                vs,s=s.split(' ',1)
                a,*end=map(int,vs.split('-'))
                if (b,c,a)==(44,24,6):s=s.removeprefix('-')
                assert a==chapters[-1]+1,(b,c,a)
                # Preserve supplied variants under the verse numbers in the footnotes.
                split=re.search(r'\\f - .*?\\ft 有古卷加：(.*?)\\\+?fv (\d+) *\\\+?fv\* *\\ft (.*?)\\f\*',s)
                if split:
                    before,num,note=split.groups()
                    assert int(num)==a+1
                    s=s[:split.start()]+('（有古卷加：'+before+'）' if before else '')+s[split.end():]
                txt,m=inline(s)
                row=rows[b,c,a]=[txt,heading,style,[],m]
                heading=style=''
                chapters[-1]=end[0] if end else a
                for v in range(a+1,chapters[-1]+1):merged[b,c,v]=(b,c,a)
                if split:
                    txt,m=inline('（有古卷加：'+note+'）')
                    rows[b,c,a+1]=[txt,'','',[],m];chapters[-1]+=1
        pack('b'+str(b),[[rows.get((b,c,v),['','','',[],[]]) for v in range(1,n+1)] for c,n in enumerate(chapters,1)])
coords=[(b,c,v) for b,cs in enumerate(index,1) for c,n in enumerate(cs,1) for v in range(1,n+1)]
assert len(index)==66 and sum(map(len,index))==1189 and len(coords)==31103
assert set(rows)|set(merged)==set(coords)
ids={k:i for i,k in enumerate(coords)}
aliases={ids[k]:ids[v] for k,v in merged.items()}
assert all(row[0] for row in rows.values())
print('Text',len(rows),'joined coordinates',len(merged))
def targets(b,c,v):
    if (b,c,v)==(43,7,53):return [(43,8,1)]
    if (b,c,v)==(64,1,14):return [(64,1,14),(64,1,15)]
    return [(b,c,v)]
kjv=[k for k in coords if k not in [(64,1,15),(66,12,18)]]
kjv.insert(kjv.index((43,8,1)),(43,7,53))
z=zipfile.ZipFile('TSK.zip')
entries={}
for test in ['ot','nt']:
 v,s,t=[z.read('modules/comments/zcom/tsk/'+test+'.bz'+i) for i in 'vsz']
 blocks=[zlib.decompress(t[a:a+n]) for a,n,l in struct.iter_unpack('<III',s)]
 i=1;last=(0,0)
 for b,c,j in kjv:
  if (b>=40)!=(test=='nt'):continue
  i+=1+(b!=last[0])+((b,c)!=last)
  last=b,c
  k,o,l=struct.unpack_from('<IIH',v,10*i)
  entries[b,c,j]=blocks[k][o:o+l].decode('latin1') if l else ''
 assert i+1==len(v)//10

fix={((1, 16, 13), '7,9,10; 22:14; 28:17:19; 32:30; Jud 6:24'): ('7,9,10; 22:14; 28:17; 32:30; Jud '
                                                             '6:24',
                                                             ''),
 ((1, 49, 8), 'Ps 18:40-43; 78:68-71; Isa 9:7; Phm 2:10,11; Heb 7:14; 10:13'): ('Ps 18:40-43; '
                                                                                '78:68-71; Isa '
                                                                                '9:7; Php 2:10,11; '
                                                                                'Heb 7:14; 10:13',
                                                                                ''),
 ((3, 4, 7), '8:15; 9:9; 16:18; Ex 30:1-10; Ps 118:27; Heb 9:21-15'): ('8:15; 9:9; 16:18; Ex '
                                                                       '30:1-10; Ps 118:27; Heb '
                                                                       '9:21',
                                                                       ''),
 ((3, 20, 7), '11:44; 19:2; Eph 1:4; Phm 2:12,13; Col 3:12; 1Th 4:3,7; Heb 12:14'): ('11:44; 19:2; '
                                                                                     'Eph 1:4; Php '
                                                                                     '2:12,13; Col '
                                                                                     '3:12; 1Th '
                                                                                     '4:3,7; Heb '
                                                                                     '12:14',
                                                                                     ''),
 ((4, 18, 21), 'Ne 10:37-29; 12:44; 13:12'): ('Ne 10:37; 12:44; 13:12', ''),
 ((9, 28, 6), '14:37; 1Ch 10:14; Pr 1:,27,28; La 2:9; Eze 20:1-3; Joh 9:31'): ('14:37; 1Ch 10:14; '
                                                                               'Pr 1:27,28; La '
                                                                               '2:9; Eze 20:1-3; '
                                                                               'Joh 9:31',
                                                                               ''),
 ((11, 1, 25), '9,19; 1Sa 11:14,15; 1Ch 29:21-13'): ('9,19; 1Sa 11:14,15; 1Ch 29:21', ''),
 ((11, 7, 15), '21; 2Ki 25:16,17; 2Ch 3:15-17; 4:12-22; Jer 52:21-13'): ('21; 2Ki 25:16,17; 2Ch '
                                                                         '3:15-17; 4:12-22; Jer '
                                                                         '52:21',
                                                                         ''),
 ((12, 5, 25), 'Pr 30:20; Eze 33:31; Mt 26:15,16,21-15; Joh 13:2,26-30'): ('Pr 30:20; Eze 33:31; '
                                                                           'Mt 26:15,16,21; Joh '
                                                                           '13:2,26-30',
                                                                           ''),
 ((14, 25, 8), '14:11; 20:6; Jud 7:7; 1Sa 14:6; Job 5:18; 9:13; Ps 20:7; 33:16-10'): ('14:11; '
                                                                                      '20:6; Jud '
                                                                                      '7:7; 1Sa '
                                                                                      '14:6; Job '
                                                                                      '5:18; 9:13; '
                                                                                      'Ps 20:7; '
                                                                                      '33:16',
                                                                                      ''),
 ((18, 38, 35), '65:1'): ('Isa 65:1', ''),
 ((19, 37, 10), '52:5:5-7; 58:10,11; 107:42,43; 1Sa 25:38,39; 2Ki 9:25,34-37'): ('52:5-7; '
                                                                                 '58:10,11; '
                                                                                 '107:42,43; 1Sa '
                                                                                 '25:38,39; 2Ki '
                                                                                 '9:25,34-37',
                                                                                 ''),
 ((19, 109, 31), '5:30,31'): ('Ac 5:30,31', ''),
 ((22, 5, 6), '3:1,2; 1Sa 28:6; Ps 22:1,2; 28:1; 80:4; 88:9-14; Isa 58:2:4,7-9'): ('3:1,2; 1Sa '
                                                                                   '28:6; Ps '
                                                                                   '22:1,2; 28:1; '
                                                                                   '80:4; 88:9-14; '
                                                                                   'Isa 58:7-9',
                                                                                   ''),
 ((24, 2, 20), 'Ex 19:8; 24:3; De 5:27; 26:17; Jos 1:16; 24:26-24; 1Sa 12:10'): ('Ex 19:8; 24:3; '
                                                                                 'De 5:27; 26:17; '
                                                                                 'Jos 1:16; 24:26; '
                                                                                 '1Sa 12:10',
                                                                                 ''),
 ((24, 25, 22), '27:3; 47:4; Eze 26:1-28:1-19; 29:18; Am 1:9,10; Zec 9:2-4'): ('27:3; 47:4; Eze '
                                                                               '26:1-28:19; 29:18; '
                                                                               'Am 1:9,10; Zec '
                                                                               '9:2-4',
                                                                               ''),
 ((26, 43, 18), '45:18,19; Ex 40:29; Le 1:5-17; 8:18-21; 16:19; Heb 9:21-13; 10:4-12'): ('45:18,19; '
                                                                                         'Ex '
                                                                                         '40:29; '
                                                                                         'Le '
                                                                                         '1:5-17; '
                                                                                         '8:18-21; '
                                                                                         '16:19; '
                                                                                         'Heb '
                                                                                         '9:21; '
                                                                                         '10:4-12',
                                                                                         ''),
 ((27, 1, 20), '2:2-11,21-13; 4:7,8-18; 5:7,8,17; Ge 41:8; Ex 7:11,12,22; 8:7,19'): ('2:2-11,21; '
                                                                                     '4:7,8-18; '
                                                                                     '5:7,8,17; Ge '
                                                                                     '41:8; Ex '
                                                                                     '7:11,12,22; '
                                                                                     '8:7,19',
                                                                                     ''),
 ((32, 1, 3), '26:19; 1Co 9:16'): ('Ac 26:19; 1Co 9:16', ''),
 ((41, 6, 1), 'Mt 13:54-4; Lu 4:16-30'): ('Mt 13:54; Lu 4:16-30', ''),
 ((42, 7, 36), 'Mt 26:6-5; Mr 14:3-9; Joh 11:2-16'): ('Mt 26:6; Mr 14:3-9; Joh 11:2-16', ''),
 ((43, 1, 51), '2Th 1:7,-9; 1Ti 3:16; Heb 1:14; Jude 1:14'): ('2Th 1:7-9; 1Ti 3:16; Heb 1:14; Jude '
                                                              '1:14',
                                                              ''),
 ((44, 7, 5), '9:5; 10:11; 11:9; 34:4; Ne 9:8; Ps 105:8-11'): ('De 9:5; 10:11; 11:9; 34:4; Ne 9:8; '
                                                               'Ps 105:8-11',
                                                               ''),
 ((46, 7, 21), '21:34; Php 4:6,11; Heb 13:5; 1Pe 5:7'): ('Lu 21:34; Php 4:6,11; Heb 13:5; 1Pe 5:7',
                                                         ''),
 ((66, 11, 17), '15; 19:6,11-21; 20:1-3; Ps 21:13; 57:11; 64:9,10; 98:1-3; 102:13-8'): ('15; '
                                                                                        '19:6,11-21; '
                                                                                        '20:1-3; '
                                                                                        'Ps 21:13; '
                                                                                        '57:11; '
                                                                                        '64:9,10; '
                                                                                        '98:1-3; '
                                                                                        '102:13',
                                                                                        '')}
used=set()
books='Ge Ex Le Nu De Jos Jud Ru 1Sa 2Sa 1Ki 2Ki 1Ch 2Ch Ezr Ne Es Job Ps Pr Ec So Isa Jer La Eze Da Ho Joe Am Ob Jon Mic Na Hab Zep Hag Zec Mal Mt Mr Lu Joh Ac Ro 1Co 2Co Ga Eph Php Col 1Th 2Th 1Ti 2Ti Tit Phm Heb Jas 1Pe 2Pe 1Jo 2Jo 3Jo Jude Re'.split()
indices={k:i for i,k in enumerate(kjv)}

errors=[];stats=collections.Counter();
def parse(src,line):
 b,c,v=src
 if (src,line) in fix:
  used.add((src,line));line=fix[src,line][0]
 line=re.sub(r', +(?=[1-3]?[A-Za-z]+ +[0-9])','; ',line)
 line=re.sub(r': +(?=\d)',':',line)
 for item in line.split(';'):
  item=item.strip()
  if not item:continue
  if item.startswith('*') or item in ['title','titles']:stats['annotations']+=1;continue
  m=re.fullmatch(r'([1-3]?[A-Za-z]+) +(.+)',item)
  if m:
   if m[1] not in books:errors.append((src,item));continue
   b=books.index(m[1])+1;item=m[2];c=1 if b in [31,57,63,64,65] else 0
  for x in item.split(','):
   if not x.strip():continue
   stats['tokens']+=1
   across=re.fullmatch(r'(\d+):(\d+)- *([1-3]?[A-Za-z]+) (\d+):(\d+)',x.strip())
   if across and across[3] in books:
    a=indices.get((b,int(across[1]),int(across[2])))
    b=books.index(across[3])+1;c=int(across[4])
    j=indices.get((b,c,int(across[5])))
    if a is None or j is None or j<a:errors.append((src,x,line));continue
    for dest in kjv[a:j+1]:
     stats['expanded']+=1
     for target in targets(*dest):yield ids[target]
    continue
   m=re.fullmatch(r'(?:(\d+):)?(\d+)(?:-(?:(\d+):)?(\d+))?',x.strip())
   if not m:errors.append((src,x,line));continue
   c=int(m[1] or c)
   a=indices.get((b,c,int(m[2])))
   end=int(m[3] or c)
   j=indices.get((b,end,int(m[4] or m[2])))
   if a is None or j is None or j<a:errors.append((src,x,line));continue
   c=end
   for dest in kjv[a:j+1]:
    stats['expanded']+=1
    for target in targets(*dest):yield ids[target]
def openbible(ids,coords,targets):
    names='Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom 1Cor 2Cor Gal Eph Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev'.split()
    coords=list(coords)
    coords.insert(coords.index((64,1,14))+1,(64,1,15))
    pos={f'{names[b-1]}.{c}.{v}':i for i,(b,c,v) in enumerate(coords)}
    local=[ids[k] if k[0]==64 else ids[targets(*k)[0]] for k in coords]
    result=defaultdict(dict)
    with zipfile.ZipFile('openbible.zip') as z:
        rows=z.read('cross_references.txt').decode().splitlines()
    skipped=0
    for line in rows[1:]:
        src,dst,votes=line.split()
        parts=dst.split('-')
        i,j=pos[parts[0]],pos[parts[-1]]
        assert i<=j
        if coords[i][0]!=coords[j][0] or j-i>=50 or src=='3John.1.14' or '3John.1.14' in parts:
            skipped+=1;continue
        a=local[pos[src]]
        for d in local[i:j+1]:
            if a!=d:result[a][d]=None
    assert skipped==190
    return result

def normalized(i):return aliases.get(i,i)
def collect(data,src,values):
    i=normalized(src)
    for value in values:
        j=normalized(value)
        if i!=j:data[i][j]=None
tsk=defaultdict(dict)
for k,entry in entries.items():
    for line in re.findall('<scripRef>(.*?)</scripRef>',entry):
        dest=list(parse(k,line))
        for src in targets(*k):collect(tsk,ids[src],dest)
assert len(entries)==31102 and len(errors)==1 and used==fix.keys()
refs=defaultdict(dict)
for i,values in openbible(ids,kjv,targets).items():collect(refs,i,values)
for prefix,groups in [('t',tsk),('o',refs)]:
    print(prefix,sum(map(len,groups.values())))
    for b in range(1,67):
        chapter={}
        for i,g in groups.items():
            if coords[i][0]!=b:continue
            if prefix=='t':chapter[i]=list(g)
            else:
                # Negative values address the matching TSK row, preserving OpenBible order.
                shared={v:-j-1 for j,v in enumerate(tsk.get(i,()))}
                chapter[i]=[shared.get(v,v) for v in g]
        pack(prefix+str(b),chapter)
compressed=subprocess.run(['node','-e','''
const data=JSON.parse(require('node:fs').readFileSync(0,'utf8'))
const {deflate}=require('pako')
for(const k of Object.keys(data)){
 data[k]=Buffer.from(deflate(JSON.stringify(data[k]),{level:9})).toString('base64')
}
process.stdout.write(JSON.stringify(data))
'''],input=encode(payload).encode(),stdout=subprocess.PIPE,check=True).stdout.decode()
for file in ['styles.css','manifest.json']:shutil.copyfile(file,out/file)
code=Path('reader.js').read_text()
bundle="const chapterSizes="+encode(index)+",joined="+encode(aliases)+",packed="+compressed+"\n"
(out/'main.js').write_text("'use strict'\n"+bundle+code)
print('main.js',len((out/'main.js').read_bytes()))
assert (out/'main.js').stat().st_size < 5_000_000
shutil.copyfile(out/'main.js','main.js')
