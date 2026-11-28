"""Generate the three approved character effects. Existing takes are reused."""
from pathlib import Path
import os,requests
out=Path(__file__).resolve().parent
key=os.getenv('ELEVENLABS_API_KEY')
character='Enormous ancient cantankerous stone dragon, resonant chest and leathery throat. '
takes={
    'purr':(4.2,'He has just eaten berries. A deep slow contented rolling purr with a gravelly 90 Hz throat flutter, two long uneven breathing pulses and a soft nasal exhale. Affectionate yet distinctly massive.'),
    'grumble':(2.35,'An irritated old dragon mutters to himself through mostly closed jaws. Three short uneven, low throaty grunts falling in pitch, a pause, then one disgruntled nasal huff. Restrained, almost comic stubbornness.'),
    'roar':(3.15,'A brief air intake, a sudden massive open-jaw bass roar, coarse upper harmonics and a long descending gravelly rattle. Unmistakably angry. Weight and readable texture on small speakers.'),
}
for name,(seconds,detail) in takes.items():
    f=out/f'kochkar-{name}.mp3'
    if f.exists() and f.stat().st_size>3000:continue
    if not key:
        raise SystemExit('Для новой записи задайте ELEVENLABS_API_KEY в окружении.')
    response=requests.post('https://api.elevenlabs.io/v1/sound-generation',params={'output_format':'mp3_44100_128'},headers={'xi-api-key':key},json={'model_id':'eleven_text_to_sound_v2','duration_seconds':seconds,'prompt_influence':.50,'text':character+detail+' Dry isolated vocal, no speech or music.'},timeout=90)
    if not response.ok:
        try:reason=response.json().get('detail',{})
        except ValueError:reason={}
        raise SystemExit(f'{name}: HTTP {response.status_code} {reason.get("status","") if isinstance(reason,dict) else ""}')
    if 'audio' not in response.headers.get('Content-Type',''):raise SystemExit('Unexpected audio response')
    f.write_bytes(response.content);print(name,len(response.content),flush=True)

