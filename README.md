# Consulteo

Application RH : consultations OSTIE, cantine, informations RH et administration des comptes.

## Développement

Configurer `backend/.env` (DATABASE_URL, AUTH_SECRET, SWAGGER_USERNAME, SWAGGER_PASSWORD, RH_USERNAME et RH_PASSWORD pour l'initialisation). Les rôles doivent être provisionnés dans PostgreSQL avant le premier démarrage.

```sh
docker compose up --build
```

Interface : http://localhost:8889. API de développement : http://localhost:8888.

## Production

```sh
docker compose -f docker-compose.production.yml up -d --build
```

Le frontend est compilé et servi par Nginx ; le backend n'est accessible que sur le réseau Docker. Le port 8889 est lié à 127.0.0.1 par défaut : prévoir un reverse proxy HTTPS pour l'accès distant. DB_HOST, DB_PORT, CONSULTEO_BIND_ADDRESS et CONSULTEO_PORT sont configurables. Ne pas exposer le service en HTTP sur un réseau non fiable.

Sauvegarder PostgreSQL avant le déploiement : le backend effectue actuellement des mises à jour de schéma au démarrage. Tester sur une base de recette avant toute mise en production.

## Règles métier

Les collaborateurs authentifiés peuvent consulter les rendez-vous collectifs à venir et rechercher les repas par matricule. Les actions de gestion restent soumises aux permissions serveur. Limiter les informations affichées au besoin métier et respecter les règles de confidentialité RH.

## Vérifications

```sh
python -m compileall -q backend
cd frontend
npm ci
npm run build
```

Ne jamais versionner les secrets, les exports RH ni les journaux contenant des données personnelles.
