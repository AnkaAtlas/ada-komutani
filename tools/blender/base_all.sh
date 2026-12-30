#!/usr/bin/env bash
# Bütün bina/dekor çıktısını üretir (4 süreç): bash tools/blender/base_all.sh [ad ...]
B="C:/Program Files/Blender Foundation/Blender 5.3/blender.exe"
cd "$(dirname "$0")" || exit 1
N=("$@"); [ $# -eq 0 ] && N=(b_{hq,oil,power,barracks,bunker,warfactory,industry,port,coastgun,airbase,satellite,scaffold,market,fishery,bank,hotel,mine,nuclear} p_{crate,container,sandbag,ruin,rock,barrier,tower})
printf '%s\n' "${N[@]}" | xargs -P 4 -I{} bash -c 'n={}; s=base_models.py; [ "${n:0:1}" = p ] && s=base_props.py; case $n in b_market|b_fishery|b_bank|b_hotel|b_mine|b_nuclear) s=base_econ.py;; esac; "'"$B"'" -b --factory-startup -P $s -- $n 2>&1 | grep -E "ucgen|Error|File" '
"$B" -b --factory-startup -P base_check.py 2>&1 | grep -E "KB|SONU|EKS|Error"
