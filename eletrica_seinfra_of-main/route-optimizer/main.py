from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from typing import List, Optional
import os, requests, time
from ortools.constraint_solver import pywrapcp, routing_enums_pb2

app = FastAPI(title='SEINFRA Route Optimizer')
OSRM_URL = os.getenv('OSRM_URL', 'https://router.project-osrm.org').rstrip('/')
GROUPS = ['ROUTE_1', 'ROUTE_2', 'ROUTE_3']

class Point(BaseModel):
    id: str
    lat: Optional[float] = None
    lng: Optional[float] = None
    location: Optional[str] = None
    locked: bool = False
    group: Optional[str] = None
class Depot(BaseModel):
    lat: Optional[float] = None
    lng: Optional[float] = None
class Request(BaseModel):
    depot: Depot
    vehicles: int = 3
    demands: List[Point]

@app.get('/health')
def health(): return {'status':'ok'}

@app.post('/optimize')
def optimize(payload: Request):
    if payload.vehicles != 3: raise HTTPException(400, 'Este planejamento requer exatamente três equipes.')
    if not payload.demands: return {'assignments': [], 'routes': []}
    if any(p.locked and p.group not in GROUPS for p in payload.demands):
        raise HTTPException(400, 'Existe demanda com grupo manual inválido.')
    depot_lat, depot_lng = payload.depot.lat, payload.depot.lng
    if depot_lat is None or depot_lng is None:
        try:
            geo = requests.get('https://nominatim.openstreetmap.org/search', params={'q':'Secretaria Municipal de Infraestrutura, Rua Macário Ferreira, 517, Serrinha, Bahia, Brasil','format':'json','limit':1}, headers={'User-Agent':'SEINFRA-Demand-Router/1.0'}, timeout=20)
            geo.raise_for_status(); result = geo.json()
            if not result: raise ValueError('Endereço da Secretaria não localizado')
            depot_lat, depot_lng = float(result[0]['lat']), float(result[0]['lon'])
        except Exception as exc:
            raise HTTPException(503, f'Configure DEPOT_LAT e DEPOT_LNG com as coordenadas exatas da Secretaria: {exc}')
    resolved = []
    for point in payload.demands:
        lat, lng = point.lat, point.lng
        if lat is None or lng is None:
            if not point.location or not point.location.strip():
                continue
            try:
                geo = requests.get('https://nominatim.openstreetmap.org/search', params={'q':f'{point.location}, Serrinha, Bahia, Brasil','format':'json','limit':1}, headers={'User-Agent':'SEINFRA-Demand-Router/1.0'}, timeout=20)
                geo.raise_for_status(); found = geo.json()
                if found:
                    lat, lng = float(found[0]['lat']), float(found[0]['lon'])
                else:
                    continue
                time.sleep(1.05)  # respeita a política de uso do Nominatim público
            except Exception:
                continue
        resolved.append((point, lat, lng))
    if not resolved: return {'assignments': [], 'routes': [], 'unlocated': len(payload.demands)}
    coords = [(depot_lng, depot_lat)] + [(lng, lat) for _,lat,lng in resolved]
    coord_text = ';'.join(f'{lng},{lat}' for lng,lat in coords)
    try:
        r = requests.get(f'{OSRM_URL}/table/v1/driving/{coord_text}', params={'annotations':'distance,duration'}, timeout=90)
        r.raise_for_status(); matrix = r.json()['distances']
    except Exception as exc:
        raise HTTPException(502, f'Falha ao consultar matriz OSRM: {exc}')
    if not matrix or any(v is None for row in matrix for v in row):
        raise HTTPException(422, 'OSRM não encontrou caminhos rodoviários para todos os pontos.')
    # Otimização de distância em metros; sem limite de duração de atendimento.
    manager = pywrapcp.RoutingIndexManager(len(matrix), 3, 0)
    routing = pywrapcp.RoutingModel(manager)
    def distance(from_index, to_index):
        a, b = manager.IndexToNode(from_index), manager.IndexToNode(to_index)
        return int(matrix[a][b])
    cb = routing.RegisterTransitCallback(distance)
    routing.SetArcCostEvaluatorOfAllVehicles(cb)
    # Demandas manualmente agrupadas ficam vinculadas ao respectivo veículo.
    for i, (point, _, _) in enumerate(resolved, start=1):
        if point.locked:
            allowed = [GROUPS.index(point.group)]
            routing.SetAllowedVehiclesForIndex(allowed, manager.NodeToIndex(i))
    params = pywrapcp.DefaultRoutingSearchParameters()
    params.first_solution_strategy = routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
    params.local_search_metaheuristic = routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    params.time_limit.FromSeconds(8)
    solution = routing.SolveWithParameters(params)
    if not solution: raise HTTPException(422, 'Não foi possível encontrar uma distribuição viável.')
    assignments, routes = [], []
    for vehicle in range(3):
        index = routing.Start(vehicle); ordered=[]; total=0
        while not routing.IsEnd(index):
            node = manager.IndexToNode(index)
            if node:
                point = resolved[node-1][0]
                ordered.append(point.id)
                assignments.append({'id':point.id,'group':GROUPS[vehicle], 'routeOrder': len(ordered)})
            previous = index; index = solution.Value(routing.NextVar(index))
            total += routing.GetArcCostForVehicle(previous, index, vehicle)
        routes.append({'group':GROUPS[vehicle], 'demandIds':ordered, 'distanceMeters':total})
    return {'assignments':assignments, 'routes':routes, 'unlocated': len(payload.demands) - len(resolved)}
