# blender -b --factory-startup -P tools/blender/air_build.py -- fighter bomber ...   (bos: hepsi)
import sys, os, importlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import air_lib
M = {}
for m in ('air_ordnance', 'air_planes', 'air_heli', 'air_defense'):
    if os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), m + '.py')): M.update(importlib.import_module(m).MODELS)
want = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
import traceback
for n in want or M:
    try: air_lib.run(n, **M[n])
    except BaseException: traceback.print_exc()
