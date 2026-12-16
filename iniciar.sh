#!/usr/bin/env bash
# Inicia CESUM-Saber abierto a la red local (los estudiantes entran con la IP de este equipo).
cd "$(dirname "$0")"
IP=$(hostname -I 2>/dev/null | awk '{print $1}')
echo "Estudiantes: http://${IP:-localhost}:8080"
python3 server/servidor.py --host 0.0.0.0 --puerto 8080
