# Architecture Consulteo

Backend: modules métier consultation, cantine, hospitalisation, arret_maladie, conge_maternite, system.
Chaque module expose un router et des modèles/schémas locaux ou partagés.
Les deux types d'absence utilisent la table existante rh_absences et le code partagé modules/absences. Aucune migration de données requise par ce refactoring.
Les imports historiques models, schemas et crud restent compatibles.
Les routes historiques restent disponibles. Les routes spécifiques des absences sont enregistrées avant la route générique.
Frontend: consultation et cantine disposent déjà de dossiers dédiés. La décomposition des grandes pages React et du noyau backend reste une étape ultérieure.
Validation avant fusion : python -m compileall backend ; démarrer Docker avec la configuration existante ; vérifier OpenAPI, authentification RH et CRUD de chaque module ; npm run build dans frontend.
