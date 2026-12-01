from pathlib import Path
import array
import json
import os
import subprocess
import sys
import wave

SOURCE = Path(__file__).resolve().parent
ROOT = Path(os.environ["BRIDGE_VIDEO_WORK"]).resolve()
OUT = Path(os.environ["BRIDGE_VIDEO_OUT"]).resolve()
OUT.mkdir(parents=True, exist_ok=True)
FFMPEG = Path(os.environ.get("BRIDGE_FFMPEG", ROOT / "deps/node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe"))
MAIN = OUT / "BRIDGE_HACKBRASIL_DEMO_3MIN.mp4"
SILENT = OUT / "BRIDGE_HACKBRASIL_DEMO_SEM_NARRACAO.mp4"
SRT = OUT / "BRIDGE_HACKBRASIL_LEGENDAS.srt"
TARGET = 175.0

def stamp(s, sep=","):
    ms = round(s * 1000)
    return f"{ms // 3600000:02}:{ms // 60000 % 60:02}:{ms // 1000 % 60:02}{sep}{ms % 1000:03}"

def ass_time(s):
    cs = round(s * 100)
    return f"{cs // 360000}:{cs // 6000 % 60:02}:{cs // 100 % 60:02}.{cs % 100:02}"

def wrap_phrase(t):
    if len(t) <= 69:
        return t
    words=t.split()
    candidates=[" ".join(words[:i]) + "\n" + " ".join(words[i:]) for i in range(2,len(words)-1)]
    return min(candidates,key=lambda s: abs(len(s.splitlines()[0])-len(s.splitlines()[1])))

def timeline():
    scenes = json.loads((SOURCE/"cenas.json").read_text(encoding="utf-8-sig"))
    sounds=[]; metadata=[]; n=0; sr=22050
    for key, name, phrases in scenes:
        group=[]
        for phrase in phrases:
            n+=1
            with wave.open(str(ROOT/f"voz/fala-{n:02}.wav"), "rb") as f:
                assert f.getnchannels()==1 and f.getsampwidth()==2
                sr=f.getframerate()
                samples=array.array("h",f.readframes(f.getnframes()))
            # Keep short lead and tail for consonants and natural phrase release.
            start=next((i for i,x in enumerate(samples) if abs(x)>55),0)
            end=len(samples)-next((i for i,x in enumerate(reversed(samples)) if abs(x)>55),0)
            sample=samples[max(0,start-round(.065*sr)):min(len(samples),end+round(.12*sr))]
            group.append((phrase,sample))
        sounds.append((key,name,group))
    raw=sum(len(sample)/sr+.18 for _,_,group in sounds for _,sample in group)+len(sounds)*.24+.5
    speed=raw/TARGET
    buf=array.array("h"); cue=[]; starts={}; script=["# Roteiro de narração","", "Bridge — Inteligência de Permanência Acadêmica · Hack Brasil 2026","","Locução sintética em português brasileiro, voz Microsoft Maria Desktop. A duração de cada trecho acompanha a gravação da interface e a leitura do arquivo exportado.",""]
    silence=lambda sec: buf.extend([0]*round(sec*sr))
    silence(.30)
    for key,name,group in sounds:
        scene_start=0 if not starts else len(buf)/sr/speed
        starts[key]={"start":scene_start}
        script.extend(["## "+stamp(scene_start)[:8]+" · "+name,""])
        silence(.11)
        for phrase,sample in group:
            a=len(buf)/sr/speed; buf.extend(sample); b=len(buf)/sr/speed
            cue.append((a,b,phrase)); script.extend([phrase,""]); silence(.18)
        silence(.13)
        starts[key]["end"]=len(buf)/sr/speed
    silence(.20)
    starts[sounds[-1][0]]["end"]=TARGET
    with wave.open(str(ROOT/"narracao-base.wav"),"wb") as f:
        f.setnchannels(1); f.setsampwidth(2); f.setframerate(sr); f.writeframes(buf.tobytes())
    timeline={"speed":speed,"duration":TARGET,"scenes":starts}
    (ROOT/"tempos.json").write_text(json.dumps(timeline,indent=2),encoding="utf-8")
    SRT.write_text("\n\n".join(f"{i}\n{stamp(a)} --> {stamp(b)}\n{wrap_phrase(t)}" for i,(a,b,t) in enumerate(cue,1))+"\n",encoding="utf-8")
    (OUT/"ROTEIRO_NARRACAO.md").write_text("\n".join(script),encoding="utf-8")
    header="""[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
ScaledBorderAndShadow: yes
WrapStyle: 2
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Legenda,Arial,45,&H00F5F9F2,&H00FFFFFF,&H00383B28,&H00383B28,0,0,0,0,100,100,0,0,1,0,0,5,35,35,0,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    rows=[]
    for a,b,t in cue:
        t=wrap_phrase(t).replace("\n",r"\N")
        rows.append(f"Dialogue: 0,{ass_time(a)},{ass_time(b)},Legenda,,0,0,0,,"+r"{\pos(960,1004)}"+t)
    (ROOT/"legendas.ass").write_text(header+"\n".join(rows)+"\n",encoding="utf-8-sig")
    print("Duração final",TARGET,"ritmo",round(speed,3),"cenas",len(starts),"legendas",len(cue))

def encode():
    tl=json.loads((ROOT/"tempos.json").read_text())
    manifest=json.loads((ROOT/"captura.json").read_text(encoding="utf-8"))
    items=[]
    for key,s in tl["scenes"].items():
        frames=manifest[key]
        assert frames
        for frame in frames:
            time=s["start"]+frame["at"]
            if time<s["end"]-.03:
                items.append((time,frame["file"]))
    items.sort()
    keep=[]
    for t,f in items:
        at=round(t*30)/30
        if keep and at<=keep[-1][0]: keep[-1]=(at,f)
        else: keep.append((at,f))
    keep[0]=(0,keep[0][1])
    lines=["ffconcat version 1.0"]
    for i,(t,f) in enumerate(keep):
        next_t=keep[i+1][0] if i+1<len(keep) else TARGET
        lines.extend([f"file '{f}'", f"duration {next_t-t:.6f}"])
    lines.extend([f"file '{keep[-1][1]}'"])
    (ROOT/"quadros.ffconcat").write_text("\n".join(lines)+"\n",encoding="utf-8")
    args=[str(FFMPEG),"-hide_banner","-loglevel","warning","-y","-safe","0","-f","concat","-i","quadros.ffconcat","-i","narracao-base.wav","-vf","fps=30,pad=1920:1080:0:0:0x183e31,ass=legendas.ass","-af",f"atempo={tl['speed']:.9f},aresample=48000,apad","-c:v","libx264","-preset","veryfast","-crf","18","-maxrate","3000k","-bufsize","6000k","-threads","4","-pix_fmt","yuv420p","-c:a","aac","-b:a","128k","-ac","2","-movflags","+faststart","-t",str(TARGET),str(MAIN)]
    with (ROOT/"codificacao.log").open("w",encoding="utf-8") as log:
        subprocess.run(args,cwd=ROOT,stdout=log,stderr=log,check=True)
    subprocess.run([str(FFMPEG),"-hide_banner","-loglevel","error","-y","-i",str(MAIN),"-f","lavfi","-i","anullsrc=r=48000:cl=stereo","-map","0:v:0","-map","1:a:0","-c:v","copy","-c:a","aac","-b:a","64k","-t",str(TARGET),"-movflags","+faststart",str(SILENT)],cwd=ROOT,check=True)
    print("Arquivos MP4",MAIN.stat().st_size,SILENT.stat().st_size,"bytes; quadros reais distintos",len(keep))

if __name__=="__main__":
    {"timeline":timeline,"encode":encode}[sys.argv[1]]()