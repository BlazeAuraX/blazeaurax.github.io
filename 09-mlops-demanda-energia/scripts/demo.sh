#!/usr/bin/env bash
# Demo completa del ciclo MLOps (requiere `docker compose up -d` antes).
# 1) entrena  2) monitoreo normal  3) ola de calor -> reentrena solo  4) API
set -euo pipefail

af() { docker compose exec -T airflow airflow "$@" 2>/dev/null; }

wait_run() {  # espera a que termine una ejecución: wait_run <dag_id> <run_id>
  local state=""
  until [[ "$state" == "success" || "$state" == "failed" ]]; do
    sleep 10
    state=$(af dags list-runs "$1" | grep "$2" | awk -F'|' '{print $3}' | tr -d ' ' || true)
  done
  echo "  -> $2: $state"
}

logs() {  # muestra las líneas [train]/[registry]/[monitor] de una ejecución
  docker compose exec -T airflow sh -c \
    "grep -hoE '\[(train|registry|monitor)\][^\"]*' /opt/airflow/logs/dag_id=$1/run_id=$2/task_id=*/attempt=*.log" || true
}

af dags unpause energy_demand_training >/dev/null
af dags unpause energy_demand_monitoring >/dev/null

echo "1) Entrenamiento inicial"
af dags trigger energy_demand_training -r demo_train >/dev/null
wait_run energy_demand_training demo_train; logs energy_demand_training demo_train

echo "2) Monitoreo con datos normales (no debería reentrenar)"
af dags trigger energy_demand_monitoring -r demo_normal >/dev/null
wait_run energy_demand_monitoring demo_normal; logs energy_demand_monitoring demo_normal

echo "3) Monitoreo con ola de calor (+8 °C, +120 MW): debería disparar reentrenamiento"
af dags trigger energy_demand_monitoring -r demo_heatwave \
  -c '{"temperature_shift": 8, "demand_shift": 120}' >/dev/null
wait_run energy_demand_monitoring demo_heatwave; logs energy_demand_monitoring demo_heatwave

retrain=""
until [[ -n "$retrain" ]]; do
  sleep 5
  retrain=$(docker compose exec -T airflow sh -c \
    "ls /opt/airflow/logs/dag_id=energy_demand_training 2>/dev/null" \
    | grep -oE 'manual__.+' | sed 's/^run_id=//' | tail -1 || true)
done
wait_run energy_demand_training "$retrain"; logs energy_demand_training "$retrain"

echo "4) La API carga el nuevo champion y predice"
curl -s -X POST localhost:8000/reload; echo
curl -s -X POST localhost:8000/predict -H 'Content-Type: application/json' -d \
  '[{"hour":20,"dayofweek":2,"month":1,"temperature":30,"lag_24":1300,"lag_168":1280,"rolling_mean_24":1150}]'
echo
