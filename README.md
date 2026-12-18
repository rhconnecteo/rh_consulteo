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


## Services RH

Le module est accessible à tous les comptes actifs. Le matricule CN peut être
saisi manuellement lorsque le compte n'est pas lié à un matricule CN ; sinon,
il est prérempli. La recherche dans `public.base` (même référentiel que Sanction RH)
récupère automatiquement le nom, les prénoms et la fonction et vérifie de
nouveau le matricule lors de l'enregistrement. Le RH doit vérifier le matricule
lors de l'activation d'un compte collaborateur.

- HRO (`hro_sanction`) : attestations et module Sanction RH.
- QVCT (`qvct`) : demandes de fiches de paie.
- HRBP (`hrbp`) : demandes de fiches de modification du montant salaire MVola.

Créer ou affecter les comptes QVCT et HRBP dans Paramètres → Administration.
Aucun compte n'est créé avec un mot de passe prédéfini. Les collaborateurs
peuvent sélectionner plusieurs types ; chaque service reçoit un dossier distinct,
avec les précisions propres à ce type. La liste se met à jour automatiquement
toutes les cinq secondes lorsque la page est visible.

Le service peut marquer un dossier en cours, prêt à récupérer sur place,
ou publier un PDF (5 Mio maximum) pour le rendre téléchargeable. Le collaborateur
confirme la récupération. Une demande saisie manuellement peut être suivie
depuis le compte qui l'a déposée, sans accès aux commentaires confidentiels
ni au PDF. Le compte personnel associé de manière unique au matricule de
destination peut aussi retrouver cette demande, télécharger le document et
confirmer sa récupération. Les équipes assignées gardent leur accès au
traitement. Le document n'est jamais exposé comme un fichier public.

Au démarrage du backend, la table `public.rh_service_requests`, ses index et les
rôles QVCT/HRBP sont créés si nécessaire. Les PDF sont stockés dans cette table,
donc inclus dans les sauvegardes PostgreSQL ; appliquer les règles internes de
confidentialité, de rétention et de sauvegarde de l'entreprise.

## Modules attribués par utilisateur

Dans **Administration → Utilisateurs**, sélectionner les modules lors de la
création d'un compte ou ouvrir le bouton « Modules » de la ligne d'un compte
existant, puis enregistrer. Les cases sont limitées aux capacités du rôle ;
les droits d’action des rôles ne sont pas modifiés.

`app_users.allowed_modules` est ajouté automatiquement au démarrage du backend.
La valeur SQL NULL conserve les accès habituels du rôle, tandis qu'un tableau
JSON (y compris un tableau vide) représente une personnalisation. Le bouton
« Rétablir les accès du rôle » revient à NULL. Le système empêche un
administrateur de retirer son propre accès à l'Administration.

Les API métier vérifient l'attribution en plus des droits du rôle. Les sessions
ouvertes reconsultent `/auth/me` toutes les deux secondes : un module désattribué
disparaît et, s'il était affiché, l'application revient à un module autorisé
ou à un écran sans module. Les informations publiques de la page de connexion
restent accessibles.
