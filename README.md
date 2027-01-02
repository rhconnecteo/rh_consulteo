# Consulteo

Application RH : consultations OSTIE, cantine, informations RH et administration des comptes.

## Développement

Configurer `backend/.env` (DATABASE_URL, AUTH_SECRET, SWAGGER_USERNAME, SWAGGER_PASSWORD, RH_USERNAME et RH_PASSWORD pour l'initialisation). Les rôles doivent être provisionnés dans `consulteo.app_roles` avant le premier démarrage (sur une base neuve, le premier lancement crée la structure puis signale les rôles manquants).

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
depuis le compte qui l'a déposée, avec accès aux commentaires partagés de ce
dossier, mais sans accès aux commentaires confidentiels ni au PDF. Le compte personnel associé de manière unique au matricule de
destination peut aussi retrouver cette demande, télécharger le document et
confirmer sa récupération. Les équipes assignées gardent leur accès au
traitement. Le document n'est jamais exposé comme un fichier public.

La liste « Mes demandes » affiche un seul commentaire par dossier, le dernier
visible par le compte connecté (ou les précisions initiales en l'absence de
nouveau commentaire). Il n'y a plus de colonne Actions dans cette liste ;
le téléchargement et la confirmation de récupération restent disponibles dans
la section séparée « Documents disponibles » pour les comptes autorisés.
Les services HRO, QVCT et HRBP conservent leurs actions de traitement et
peuvent enregistrer un commentaire indépendamment du statut. L'historique
est conservé en base, sans conversation affichée. Les commentaires réservés
restent accessibles uniquement au collaborateur identifié et au service assigné.
Les listes s'actualisent automatiquement toutes les cinq secondes.
Ne pas saisir de données salariales ou bancaires confidentielles dans les messages
partagés.

Au démarrage du backend, les tables `consulteo.rh_service_requests` et
`consulteo.rh_service_comments`, leurs index et les rôles QVCT/HRBP sont créés
si nécessaire. Les PDF sont stockés dans cette table,
donc inclus dans les sauvegardes PostgreSQL ; appliquer les règles internes de
confidentialité, de rétention et de sauvegarde de l'entreprise.

## Modules attribués par utilisateur

Dans **Administration → Utilisateurs**, sélectionner les modules lors de la
création d'un compte ou ouvrir le bouton « Modules » de la ligne d'un compte
existant, puis enregistrer. Les cases sont limitées aux capacités du rôle ;
les droits d’action des rôles ne sont pas modifiés.

`consulteo.app_users.allowed_modules` est ajouté automatiquement au démarrage du backend.
La valeur SQL NULL conserve les accès habituels du rôle, tandis qu'un tableau
JSON (y compris un tableau vide) représente une personnalisation. Le bouton
« Rétablir les accès du rôle » revient à NULL. Le système empêche un
administrateur de retirer son propre accès à l'Administration.

Les API métier vérifient l'attribution en plus des droits du rôle. Les sessions
ouvertes reconsultent `/auth/me` toutes les deux secondes : un module désattribué
disparaît et, s'il était affiché, l'application revient à un module autorisé
ou à un écran sans module. Les informations publiques de la page de connexion
restent accessibles.


## Schéma PostgreSQL dédié : consulteo

Tous les objets propres à Consulteo résident désormais dans le schéma
`consulteo` de la **même base PostgreSQL**. Le référentiel partagé
`public.base` reste à sa place et les tables des autres applications ne sont
pas déplacées. Les noms des six tables disciplinaires sont préfixés par
`sanction_` pour faciliter le diagnostic.

| Module | Tables dans `consulteo` |
|---|---|
| Consultation | rdvostie, ostie_presence, blocked_slots |
| Cantine | cantine, cantine_settings, cantine_meals_available, cantine_addition_snapshots, cantine_mail_actions |
| Hospitalisation / absences | hospitalisations, rh_absences |
| Administration | app_roles, app_users, audit_logs, rh_information |
| Services RH | rh_service_requests, rh_service_comments |
| Sanction RH | sanction_dossiers, sanction_demex, sanction_decisions, sanction_historique, sanction_jours_feries, sanction_suivi_etapes |
| Vues Sanction RH | v_suivi_dossiers, v_kpi_sanctions |

### Installation existante : migration obligatoire

**Prévoir un créneau de maintenance et une sauvegarde restaurable**. Tester sur
une copie de la base, vérifier que les tables de la liste appartiennent bien à
Consulteo et que les autres applications / rapports SQL ne dépendent pas de
leurs anciens noms. Les requêtes Power BI/SQL existantes devront qualifier les
nouveaux noms. Ne pas appliquer pendant que l'ancien backend exécute des écritures.

Pour un déploiement Docker Compose de développement :

```bash
docker compose stop backend
git pull origin main
docker compose build backend

# Diagnostic uniquement : aucun changement de schéma.
docker compose run --rm --no-deps backend python -m schema_migration

# Après la sauvegarde, le diagnostic et validation de la base cible :
docker compose run --rm --no-deps backend python -m schema_migration --apply

docker compose up -d --build
```

Pour la production, utiliser les mêmes commandes Compose avec
`-f docker-compose.production.yml`. Ne pas redémarrer le backend si la migration
échoue. Pour une base ancienne, le nouveau backend refuse de démarrer tant que
des objets historiques existent : il ne crée pas de tables vides qui
masqueraient les données historiques.

Alternative graphique dans pgAdmin : avec le rôle PostgreSQL propriétaire
des objets (idéalement le rôle déjà utilisé par Consulteo), ouvrir le Query Tool
sur la bonne base et exécuter intégralement
[`backend/migrations/001_consulteo_schema.sql`](backend/migrations/001_consulteo_schema.sql)
après l'arrêt du backend et la sauvegarde. Le bloc est atomique ; une erreur
annule tous les déplacements. Relancer le fichier est sans effet si tout a
déjà été déplacé. Ne pas supprimer un objet en double : analyser les deux
versions avant de décider comment les réconcilier.

La migration utilise des déplacements PostgreSQL `ALTER ... SET SCHEMA`, non
des copies ni des suppressions de lignes. Elle conserve les objets d'origine,
les données (y compris PDF et mots de passe hachés), clés, index, contraintes
et séquences possédées par les tables. Le schéma historique `sanction_rh`
n'est pas supprimé. Le rôle du backend doit disposer des droits nécessaires
sur le nouveau schéma ; si le SQL est exécuté avec un autre rôle propriétaire,
faire configurer les droits ciblés par l'administrateur de la base. Ne pas
accorder de privilèges d'accès à PUBLIC sur les données RH.

### Diagnostic après migration

Dans pgAdmin, rafraîchir **Schemas → consulteo → Tables / Views**. Vérification :

```sql
SELECT table_name, table_type
FROM information_schema.tables
WHERE table_schema = 'consulteo'
ORDER BY table_type, table_name;

SELECT to_regclass('public.base') AS referentiel_partage;
```

Pour revenir à l'ancien code, une restauration de la sauvegarde ou une migration
inverse explicitement préparée est nécessaire ; ne pas relancer un ancien
backend sur des tables déjà déplacées.


### Transport

Le module Transport est disponible pour les comptes RH, Production, Support et Collaborateur ayant accès au module. Seul le RH gère les cars, arrêts et affectations ; les autres profils voient le catalogue et leur propre affectation (matricule associé au compte). Les comptes aux modules personnalisés doivent recevoir explicitement l'accès Transport dans Administration.

Au démarrage du backend, le schéma `consulteo` reçoit les tables `transport_cars`, `transport_trajets`, `transport_affectations` et `transport_initialisation`. Le catalogue initial reprend les 11 cars et les 105 arrêts de Feuil1 de Classeur21.xlsx, sans réimporter les feuilles redondantes et sans réinitialiser les modifications aux démarrages suivants. Les affectations sont à renseigner par le RH ; elles sont régulières, une par matricule, vérifié dans `public.base` en lecture seule. Les suppressions de cars ou trajets utilisés sont protégées. Aucun suivi de présence ou d'embarquement n'est déduit de l'affectation.

La carte Google My Maps fournie est intégrée par iframe dans le module. L'accès dépend des paramètres de partage Google. Les modifications du catalogue ne redessinent pas la carte Google : ses tracés restent gérés dans My Maps.
