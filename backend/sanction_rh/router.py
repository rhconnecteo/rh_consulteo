from datetime import date, datetime, timedelta, time
from zoneinfo import ZoneInfo
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session
from auth import require_role
from system.directory import require_team_target
from database import get_db, engine

router = APIRouter(prefix="/sanction-rh", tags=["Sanction RH"])
access = require_role("production", "support", "rh", "hro_sanction", module="sanction-rh")
rh = require_role("hro_sanction", module="sanction-rh")
create_access = require_role("production", "support", "hro_sanction", module="sanction-rh")
overview_access = require_role("rh", "hro_sanction", module="sanction-rh")
READ_ALL_ROLES = frozenset(("rh","hro_sanction"))


def can_read_all(user):
    return user["role"] in READ_ALL_ROLES


def can_read_dossier(user, owner):
    return owner is not None and (can_read_all(user) or owner == int(user["user_id"]))

STEPS = ["Demande créée", "Réception de la demande", "DEMEX remise", "En attente de réponse DEMEX", "Réception de réponse DEMEX", "Analyse de la réponse", "En attente de décision", "Convocation EPL", "EPL réalisé", "Notification de la sanction", "Dossier clôturé"]
DECISIONS = ["Sans sanction", "Sanction 1er degré", "Sanction 2e degré", "Procédure EPL"]

def close_previously_notified_dossiers(db):
    """Close only complete, already-notified dossiers from the previous workflow."""
    db.execute(text("""WITH eligible AS (
        SELECT d.id, d.statut_actuel
        FROM consulteo.sanction_dossiers d
        JOIN consulteo.sanction_decisions s ON s.dossier_id=d.id
        JOIN consulteo.sanction_demex m ON m.dossier_id=d.id
        WHERE d.date_cloture IS NULL AND d.statut_actuel='Notification de la sanction'
          AND s.faute_qualifiee IS TRUE
          AND d.date_reception_rh IS NOT NULL
          AND m.date_reelle_demex IS NOT NULL AND m.date_reception_reponse_demex>=m.date_reelle_demex
          AND btrim(coalesce(m.analyse_reponse,''))<>''
          AND (
            (s.decision='Sanction 1er degré' AND s.type_sanction IN ('Avertissement oral','Avertissement écrit','Blâme')
             AND s.date_notification_degre BETWEEN m.date_reception_reponse_demex AND now())
            OR (s.decision='Sanction 2e degré' AND s.type_sanction IN ('Avertissement oral','Avertissement écrit','Blâme','Mise à pied')
             AND s.date_notification_degre BETWEEN m.date_reception_reponse_demex AND now())
            OR (s.decision='Procédure EPL' AND s.resultat_epl IN ('Mise à pied','Licenciement avec préavis','Licenciement sans préavis')
             AND s.type_sanction=s.resultat_epl AND s.date_convocation_epl IS NOT NULL
             AND s.date_reelle_epl>=s.date_convocation_epl
             AND s.date_notification_finale BETWEEN s.date_reelle_epl AND now())
          )
          AND (s.type_sanction<>'Mise à pied' OR
               (s.date_debut_mise_a_pied IS NOT NULL AND s.date_fin_mise_a_pied>=s.date_debut_mise_a_pied))
        FOR UPDATE OF d
    ), closed AS (
        UPDATE consulteo.sanction_dossiers d SET statut_actuel='Dossier clôturé',
            date_cloture=now(), updated_at=now(), date_retour_rh=now()
        FROM eligible e WHERE d.id=e.id AND d.date_cloture IS NULL
        RETURNING d.id,e.statut_actuel AS ancien_statut
    )
    INSERT INTO consulteo.sanction_historique(dossier_id,utilisateur_id,utilisateur,ancien_statut,nouveau_statut,commentaire)
    SELECT id,0,'Système',ancien_statut,'Dossier clôturé','Clôture automatique : notification déjà enregistrée.'
    FROM closed"""))


def init_sanctions():
    with engine.begin() as db:
        db.execute(text("""CREATE TABLE IF NOT EXISTS consulteo.sanction_dossiers (
            id BIGSERIAL PRIMARY KEY, ref_dossier TEXT UNIQUE,
            demandeur_id BIGINT NOT NULL, demandeur TEXT NOT NULL,
            matricule TEXT NOT NULL, nom_prenoms TEXT NOT NULL, fonction TEXT, service TEXT,
            date_faits DATE, description_faits TEXT NOT NULL,
            date_demande TIMESTAMPTZ NOT NULL DEFAULT now(),
            statut_actuel TEXT NOT NULL DEFAULT 'Demande créée',
            date_reception_rh TIMESTAMPTZ, date_retour_rh TIMESTAMPTZ,
            observations_rh TEXT, date_cloture TIMESTAMPTZ, updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )"""))
        db.execute(text("""CREATE TABLE IF NOT EXISTS consulteo.sanction_demex (
            dossier_id BIGINT PRIMARY KEY REFERENCES consulteo.sanction_dossiers(id),
            date_reelle_demex TIMESTAMPTZ, echeance_remise_demex TIMESTAMPTZ,
            date_reception_reponse_demex TIMESTAMPTZ, echeance_reponse_demex TIMESTAMPTZ,
            analyse_reponse TEXT
        )"""))
        db.execute(text("""CREATE TABLE IF NOT EXISTS consulteo.sanction_decisions (
            dossier_id BIGINT PRIMARY KEY REFERENCES consulteo.sanction_dossiers(id),
            decision TEXT, type_sanction TEXT, date_notification_degre TIMESTAMPTZ,
            date_convocation_epl TIMESTAMPTZ, echeance_epl TIMESTAMPTZ, date_reelle_epl TIMESTAMPTZ,
            echeance_notification TIMESTAMPTZ, date_notification_finale TIMESTAMPTZ
        )"""))
        db.execute(text("""CREATE TABLE IF NOT EXISTS consulteo.sanction_historique (
            id BIGSERIAL PRIMARY KEY, dossier_id BIGINT NOT NULL REFERENCES consulteo.sanction_dossiers(id),
            utilisateur_id BIGINT NOT NULL, utilisateur TEXT NOT NULL,
            ancien_statut TEXT, nouveau_statut TEXT NOT NULL, commentaire TEXT,
            date_action TIMESTAMPTZ NOT NULL DEFAULT now()
        )"""))
        db.execute(text("""CREATE OR REPLACE VIEW consulteo.v_suivi_dossiers AS
            SELECT d.id,d.ref_dossier,d.demandeur_id,d.demandeur,d.matricule,d.nom_prenoms,d.fonction,d.service,
            d.date_faits,d.description_faits,d.date_demande,d.statut_actuel,d.date_reception_rh,d.date_retour_rh,
            d.observations_rh,d.date_cloture,d.updated_at, m.date_reelle_demex,m.echeance_remise_demex,m.date_reception_reponse_demex,
            m.echeance_reponse_demex,m.analyse_reponse,s.decision,s.type_sanction,s.date_notification_degre,
            s.date_convocation_epl,s.echeance_epl,s.date_reelle_epl,s.echeance_notification,s.date_notification_finale,
            NULL::text AS prochaine_action,NULL::timestamptz AS echeance_prochaine_action,
            NULL::integer AS jours_retard,NULL::text AS alerte_delai
            FROM consulteo.sanction_dossiers d LEFT JOIN consulteo.sanction_demex m ON m.dossier_id=d.id
            LEFT JOIN consulteo.sanction_decisions s ON s.dossier_id=d.id"""))

        db.execute(text("INSERT INTO consulteo.app_roles(code,label) VALUES ('hro_sanction','HRO – Suivi des sanctions') ON CONFLICT (code) DO NOTHING"))
        db.execute(text("ALTER TABLE consulteo.sanction_dossiers ADD COLUMN IF NOT EXISTS procedure_code TEXT"))
        db.execute(text("ALTER TABLE consulteo.sanction_decisions ADD COLUMN IF NOT EXISTS faute_qualifiee BOOLEAN, ADD COLUMN IF NOT EXISTS date_debut_mise_a_pied DATE, ADD COLUMN IF NOT EXISTS date_fin_mise_a_pied DATE, ADD COLUMN IF NOT EXISTS resultat_epl TEXT"))
        db.execute(text("ALTER TABLE consulteo.sanction_dossiers ADD COLUMN IF NOT EXISTS type_faits TEXT, ADD COLUMN IF NOT EXISTS autre_type_faits TEXT, ADD COLUMN IF NOT EXISTS recidive BOOLEAN NOT NULL DEFAULT false"))
        db.execute(text("CREATE TABLE IF NOT EXISTS consulteo.sanction_jours_feries (jour DATE PRIMARY KEY, libelle TEXT NOT NULL)"))
        db.execute(text("""CREATE TABLE IF NOT EXISTS consulteo.sanction_suivi_etapes (
            dossier_id BIGINT REFERENCES consulteo.sanction_dossiers(id), ordre INTEGER, libelle TEXT NOT NULL,
            ancre INTEGER NOT NULL, delai INTEGER NOT NULL, unite TEXT NOT NULL,
            echeance TIMESTAMPTZ, date_reelle TIMESTAMPTZ, commentaire TEXT, utilisateur TEXT,
            PRIMARY KEY(dossier_id,ordre))"""))
        db.execute(text("""CREATE OR REPLACE VIEW consulteo.v_kpi_sanctions AS
            SELECT e.*, d.procedure_code, d.ref_dossier,
            CASE WHEN e.echeance IS NULL THEN 'À démarrer'
            WHEN e.date_reelle IS NOT NULL THEN CASE WHEN e.date_reelle <= e.echeance THEN 'Respecté' ELSE 'Non respecté' END
            WHEN now()>e.echeance THEN 'En retard'
            WHEN EXISTS(SELECT 1 FROM consulteo.sanction_suivi_etapes p WHERE p.dossier_id=e.dossier_id AND p.ordre<e.ordre AND p.date_reelle IS NULL) THEN 'À démarrer'
            ELSE 'En cours' END AS kpi
            FROM consulteo.sanction_suivi_etapes e JOIN consulteo.sanction_dossiers d ON d.id=e.dossier_id"""))
        close_previously_notified_dossiers(db)

def lookup(db, matricule):
    # Read JSON keys to tolerate existing column naming conventions without dynamic SQL.
    try:
        rows = db.execute(text("""SELECT to_jsonb(b) AS data FROM public.base b
            WHERE upper(trim(coalesce(to_jsonb(b)->>'matricule',to_jsonb(b)->>'Matricule'))) = upper(trim(:m)) LIMIT 2"""), {"m":matricule}).mappings().all()
    except Exception:
        db.rollback()
        raise HTTPException(503, "La table public.base est indisponible.")
    if len(rows) != 1:
        raise HTTPException(404 if not rows else 409, "Matricule introuvable ou non unique dans la base.")
    b = {k.lower().replace(" ", "_"):v for k,v in rows[0]["data"].items()}
    def pick(*keys):
        return next((str(b[k]) for k in keys if b.get(k)), "")
    name = pick("nom_prenoms","nom_prenom","nom_et_prénoms","nom_prénoms","nom_et_prenoms","nom_&_prénoms","nom_complet") or " ".join(filter(None,[pick("nom"),pick("prenoms","prénoms","prenom","prénom")]))
    if not name:
        raise HTTPException(409,"Nom du collaborateur non renseigné dans la base.")
    return {"matricule":pick("matricule"),"nom_prenoms":name,"fonction":pick("fonction","poste"),"service":pick("service","rattachement","pole","pôle")}

SANCTION_TYPES = ["Avertissement oral","Avertissement écrit","Blâme","Mise à pied","Licenciement sans préavis","Licenciement avec préavis"]

FACT_TYPES = ["Harcèlement","Non-atteinte des objectifs sur 2 mois","Insubordination","Retards répétitifs","Absences répétitives","Erreur de traitement","Situation inacceptable","Non-respect du planning","Autres"]

class Creation(BaseModel):
    matricule: str = Field(min_length=1,max_length=50)
    description_faits: str = Field(min_length=1,max_length=20000)
    date_faits: date
    type_faits: str
    autre_type_faits: str | None = Field(default=None,max_length=250)
    recidive: bool = False

class Retour(BaseModel):
    statut: str
    observations: str = Field(default="",max_length=20000)
    decision: str | None = None
    type_sanction: str | None = Field(default=None,max_length=200)
    analyse: str | None = Field(default=None,max_length=20000)

def history(db, dossier, user, old, new, comment=None):
    db.execute(text("""INSERT INTO consulteo.sanction_historique(dossier_id,utilisateur_id,utilisateur,ancien_statut,nouveau_statut,commentaire)
        VALUES (:id,:uid,:u,:old,:new,:comment)"""),dict(id=dossier,uid=int(user["user_id"]),u=user["username"],old=old,new=new,comment=comment))

@router.get("/collaborateur/{matricule}")
def collaborator(matricule: str, user=Depends(create_access), db: Session=Depends(get_db)):
    require_team_target(db,user,matricule)
    return lookup(db,matricule)

@router.get("/dossiers")
def dossiers(user=Depends(access), db: Session=Depends(get_db)):
    cols = "*" if can_read_all(user) else "id,ref_dossier,date_demande,demandeur,matricule,nom_prenoms,fonction,service,description_faits,date_faits,statut_actuel,date_retour_rh,date_cloture,updated_at"
    where = "" if can_read_all(user) else " WHERE demandeur_id=:uid"
    return [dict(r) for r in db.execute(text("SELECT "+cols+", (SELECT d.type_faits FROM consulteo.sanction_dossiers d WHERE d.id=v.id) AS type_faits, (SELECT d.autre_type_faits FROM consulteo.sanction_dossiers d WHERE d.id=v.id) AS autre_type_faits, (SELECT d.recidive FROM consulteo.sanction_dossiers d WHERE d.id=v.id) AS recidive FROM consulteo.v_suivi_dossiers v"+where+" ORDER BY id DESC"),{"uid":int(user["user_id"])}).mappings()]

@router.post("/dossiers",status_code=201)
def create(payload: Creation,user=Depends(create_access),db: Session=Depends(get_db)):
    if payload.type_faits not in FACT_TYPES:
        raise HTTPException(422,"Type de faits invalide.")
    if payload.type_faits == "Autres" and not (payload.autre_type_faits or "").strip():
        raise HTTPException(422,"Précisez le type de faits.")
    if payload.date_faits > datetime.now(TZ).date():
        raise HTTPException(422,"La date d’incident ne peut pas être future.")
    require_team_target(db,user,payload.matricule)
    b=lookup(db,payload.matricule)
    if not payload.description_faits.strip():
        raise HTTPException(422,"Description obligatoire.")
    row=db.execute(text("""INSERT INTO consulteo.sanction_dossiers(demandeur_id,demandeur,matricule,nom_prenoms,fonction,service,date_faits,description_faits,type_faits,autre_type_faits,recidive)
        VALUES (:uid,:u,:matricule,:nom_prenoms,:fonction,:service,:faits,:description,:type_faits,:autre,:recidive) RETURNING id"""),
        dict(**b,uid=int(user["user_id"]),u=user["username"],faits=payload.date_faits,description=payload.description_faits.strip(),type_faits=payload.type_faits,autre=(payload.autre_type_faits or "").strip() if payload.type_faits=="Autres" else None,recidive=payload.recidive)).scalar_one()
    ref=db.execute(text("""UPDATE consulteo.sanction_dossiers SET ref_dossier='SAN-'||to_char(date_demande AT TIME ZONE 'Indian/Antananarivo','YYYY')||'-'||lpad(id::text,greatest(4,length(id::text)),'0') WHERE id=:id RETURNING ref_dossier"""),{"id":row}).scalar_one()
    history(db,row,user,None,STEPS[0])
    db.commit()
    return {"id":row,"ref_dossier":ref}

@router.get("/dossiers/{id}/historique")
def timeline(id:int,user=Depends(access),db:Session=Depends(get_db)):
    owner=db.execute(text("SELECT demandeur_id FROM consulteo.sanction_dossiers WHERE id=:id"),{"id":id}).scalar_one_or_none()
    if not can_read_dossier(user, owner):
        raise HTTPException(404,"Dossier introuvable.")
    cols="*" if can_read_all(user) else "id,nouveau_statut,date_action"
    return [dict(r) for r in db.execute(text("SELECT "+cols+" FROM consulteo.sanction_historique WHERE dossier_id=:id ORDER BY id"),{"id":id}).mappings()]

@router.put("/dossiers/{id}/retour")
def update(id:int,payload:Retour,user=Depends(rh),db:Session=Depends(get_db)):
    old=db.execute(text("SELECT statut_actuel FROM consulteo.sanction_dossiers WHERE id=:id FOR UPDATE"),{"id":id}).scalar_one_or_none()
    if old is None: raise HTTPException(404,"Dossier introuvable.")
    if db.execute(text("SELECT procedure_code FROM consulteo.sanction_dossiers WHERE id=:id"),{"id":id}).scalar_one():
        raise HTTPException(409,"Utilisez le suivi des étapes de la procédure.")
    if old==STEPS[-1]: raise HTTPException(409,"Dossier clôturé.")
    if payload.statut not in STEPS[1:] or (payload.decision and payload.decision not in DECISIONS):
        raise HTTPException(422,"Retour ou décision invalide.")
    if payload.type_sanction is not None and payload.type_sanction not in SANCTION_TYPES:
        raise HTTPException(422,"Type de sanction invalide.")
    p={"id":id,"s":payload.statut,"obs":payload.observations}
    db.execute(text("""UPDATE consulteo.sanction_dossiers SET statut_actuel=:s,date_retour_rh=now(),updated_at=now(),
        observations_rh=:obs,date_reception_rh=CASE WHEN :s='Réception de la demande' THEN coalesce(date_reception_rh,now()) ELSE date_reception_rh END,
        date_cloture=CASE WHEN :s='Dossier clôturé' THEN now() ELSE date_cloture END WHERE id=:id"""),p)
    db.execute(text("INSERT INTO consulteo.sanction_demex(dossier_id) VALUES (:id) ON CONFLICT DO NOTHING"),p)
    db.execute(text("""UPDATE consulteo.sanction_demex SET date_reelle_demex=CASE WHEN :s='DEMEX remise' THEN coalesce(date_reelle_demex,now()) ELSE date_reelle_demex END,
        date_reception_reponse_demex=CASE WHEN :s='Réception de réponse DEMEX' THEN coalesce(date_reception_reponse_demex,now()) ELSE date_reception_reponse_demex END,
        analyse_reponse=coalesce(:analyse,analyse_reponse) WHERE dossier_id=:id"""),dict(**p,analyse=payload.analyse))
    db.execute(text("INSERT INTO consulteo.sanction_decisions(dossier_id) VALUES (:id) ON CONFLICT DO NOTHING"),p)
    db.execute(text("""UPDATE consulteo.sanction_decisions SET decision=coalesce(:decision,decision),type_sanction=coalesce(:type,type_sanction),
        date_convocation_epl=CASE WHEN :s='Convocation EPL' THEN coalesce(date_convocation_epl,now()) ELSE date_convocation_epl END,
        date_reelle_epl=CASE WHEN :s='EPL réalisé' THEN coalesce(date_reelle_epl,now()) ELSE date_reelle_epl END,
        date_notification_degre=CASE WHEN :s='Notification de la sanction' AND coalesce(:decision,decision) IN ('Sanction 1er degré','Sanction 2e degré') THEN coalesce(date_notification_degre,now()) ELSE date_notification_degre END,
        date_notification_finale=CASE WHEN :s='Notification de la sanction' THEN coalesce(date_notification_finale,now()) ELSE date_notification_finale END WHERE dossier_id=:id"""),dict(**p,decision=payload.decision,type=payload.type_sanction))
    history(db,id,user,old,payload.statut,payload.observations)
    db.commit()
    return {"ok":True}

TZ = ZoneInfo("Indian/Antananarivo")
PROCEDURES = {
 "cdi12": [("Réception du constat",0,0,"jours"),("Analyse du constat",0,1,"jours"),("Élaboration DEMEX",0,1,"jours"),("Transmission DEMEX avec AR",0,1,"jours"),("Réception réponse DEMEX",0,4,"jours"),("Analyse de la réponse",0,6,"jours"),("Décision disciplinaire",0,6,"jours"),("Notification signée",0,6,"jours"),("Classement du dossier",0,6,"jours"),("Mise à jour de la base",0,6,"jours")],
 "cdi3": [("Réception du constat",0,0,"jours"),("Élaboration DEMEX",0,1,"jours"),("Transmission DEMEX",0,1,"jours"),("Réception réponse DEMEX",0,4,"jours"),("Transmission réponse au manager",0,6,"jours"),("Analyse de la réponse",0,6,"jours"),("Convocation EPL avec AR",0,6,"jours"),("EPL réalisé",7,72,"heures"),("Notification signée",8,3,"jours"),("Notification collaborateur avec AR",8,3,"jours"),("Classement du dossier",10,6,"jours"),("Mise à jour de la base",10,6,"jours")],
 "interim": [(s,0,0,"jours") for s in ["Constat du comportement fautif","Remontée du constat","Catégorisation des faits","Traitement selon la nature de la faute","Transmission au prestataire","Classement du dossier"]]
}
def deadline(anchor, n, unit, holidays):
    local=anchor.astimezone(TZ)
    if unit=="heures": return local+timedelta(hours=n)
    day=local.date()
    while n:
        day+=timedelta(days=1)
        if day.weekday()<5 and day not in holidays: n-=1
    return datetime.combine(day,time.max,TZ)

def holidays_for(db):
    return set(db.execute(text("SELECT jour FROM consulteo.sanction_jours_feries")).scalars())

class ProcedureChoice(BaseModel):
    code: str
class StepCompletion(BaseModel):
    commentaire: str = Field(default="",max_length=20000)
    type_sanction: str | None = None
class Holiday(BaseModel):
    jour: date
    libelle: str = Field(min_length=1,max_length=200)

@router.get("/jours-feries")
def holidays(user=Depends(overview_access),db:Session=Depends(get_db)):
    return [dict(r) for r in db.execute(text("SELECT * FROM consulteo.sanction_jours_feries ORDER BY jour")).mappings()]

@router.post("/jours-feries")
def add_holiday(payload:Holiday,user=Depends(rh),db:Session=Depends(get_db)):
    db.execute(text("INSERT INTO consulteo.sanction_jours_feries VALUES (:jour,:libelle) ON CONFLICT(jour) DO UPDATE SET libelle=excluded.libelle"),payload.model_dump())
    db.commit()
    return {"ok":True}

@router.get("/kpi")
def kpi(user=Depends(overview_access),db:Session=Depends(get_db)):
    return [dict(r) for r in db.execute(text("SELECT procedure_code,libelle,kpi,count(*) AS nombre FROM consulteo.v_kpi_sanctions GROUP BY 1,2,3 ORDER BY 1,2,3")).mappings()]

@router.get("/dossiers/{id}/etapes")
def get_steps(id:int,user=Depends(access),db:Session=Depends(get_db)):
    d=db.execute(text("SELECT demandeur_id,procedure_code FROM consulteo.sanction_dossiers WHERE id=:id"),{"id":id}).mappings().first()
    if not d or not can_read_dossier(user, d["demandeur_id"]): raise HTTPException(404,"Dossier introuvable.")
    cols="*" if can_read_all(user) else "ordre,libelle,echeance,date_reelle,kpi"
    return {"procedure":d["procedure_code"],"etapes":[dict(r) for r in db.execute(text("SELECT "+cols+" FROM consulteo.v_kpi_sanctions WHERE dossier_id=:id ORDER BY ordre"),{"id":id}).mappings()]}

@router.post("/dossiers/{id}/procedure")
def choose(id:int,payload:ProcedureChoice,user=Depends(rh),db:Session=Depends(get_db)):
    d=db.execute(text("SELECT * FROM consulteo.sanction_dossiers WHERE id=:id FOR UPDATE"),{"id":id}).mappings().first()
    if not d: raise HTTPException(404,"Dossier introuvable.")
    if d["procedure_code"] or d["date_cloture"] or d["statut_actuel"]!="Demande créée": raise HTTPException(409,"Dossier déjà engagé : historique conservé.")
    if payload.code not in PROCEDURES: raise HTTPException(422,"Procédure invalide.")
    holidays=holidays_for(db)
    for i,(label,anchor,n,unit) in enumerate(PROCEDURES[payload.code],1):
        db.execute(text("""INSERT INTO consulteo.sanction_suivi_etapes(dossier_id,ordre,libelle,ancre,delai,unite,echeance)
            VALUES (:id,:i,:label,:anchor,:n,:unit,:due)"""),dict(id=id,i=i,label=label,anchor=anchor,n=n,unit=unit,due=deadline(d["date_demande"],n,unit,holidays) if anchor==0 else None))
    db.execute(text("UPDATE consulteo.sanction_dossiers SET procedure_code=:code,updated_at=now() WHERE id=:id"),dict(id=id,code=payload.code))
    history(db,id,user,d["statut_actuel"],d["statut_actuel"],"Procédure : "+payload.code)
    db.commit()
    return {"ok":True}

@router.post("/dossiers/{id}/etapes/{ordre}")
def complete(id:int,ordre:int,payload:StepCompletion,user=Depends(rh),db:Session=Depends(get_db)):
    d=db.execute(text("SELECT * FROM consulteo.sanction_dossiers WHERE id=:id FOR UPDATE"),{"id":id}).mappings().first()
    if not d or not d["procedure_code"] or d["date_cloture"]: raise HTTPException(409,"Dossier indisponible.")
    e=db.execute(text("SELECT * FROM consulteo.sanction_suivi_etapes WHERE dossier_id=:id AND date_reelle IS NULL ORDER BY ordre LIMIT 1"),{"id":id}).mappings().first()
    if not e or e["ordre"]!=ordre: raise HTTPException(409,"Respectez l’ordre des étapes.")
    if payload.type_sanction and payload.type_sanction not in SANCTION_TYPES: raise HTTPException(422,"Type invalide.")
    now=datetime.now(TZ)
    db.execute(text("UPDATE consulteo.sanction_suivi_etapes SET date_reelle=:now,commentaire=:obs,utilisateur=:u WHERE dossier_id=:id AND ordre=:ordre"),dict(id=id,ordre=ordre,now=now,obs=payload.commentaire,u=user["username"]))
    for p in db.execute(text("SELECT * FROM consulteo.sanction_suivi_etapes WHERE dossier_id=:id AND ancre=:ordre"),dict(id=id,ordre=ordre)).mappings():
        db.execute(text("UPDATE consulteo.sanction_suivi_etapes SET echeance=:due WHERE dossier_id=:id AND ordre=:i"),dict(id=id,i=p["ordre"],due=deadline(now,p["delai"],p["unite"],holidays_for(db))))
    if payload.type_sanction:
        db.execute(text("INSERT INTO consulteo.sanction_decisions(dossier_id,type_sanction) VALUES (:id,:type) ON CONFLICT(dossier_id) DO UPDATE SET type_sanction=excluded.type_sanction"),dict(id=id,type=payload.type_sanction))
    closed=ordre==len(PROCEDURES[d["procedure_code"]])
    status="Dossier clôturé" if closed else e["libelle"]
    db.execute(text("UPDATE consulteo.sanction_dossiers SET statut_actuel=:s,date_retour_rh=:now,updated_at=:now,date_cloture=CASE WHEN :closed THEN :now ELSE date_cloture END WHERE id=:id"),dict(id=id,s=status,now=now,closed=closed))
    history(db,id,user,d["statut_actuel"],status,payload.commentaire)
    db.commit()
    return {"ok":True}

class SuiviForm(BaseModel):
    reception_demande: bool = False
    faute_qualifiee: bool | None = None
    date_debut_mise_a_pied: date | None = None
    date_fin_mise_a_pied: date | None = None
    resultat_epl: str | None = None
    date_reelle_demex: datetime | None = None
    date_reception_reponse_demex: datetime | None = None
    analyse_reponse: str | None = None
    decision: str | None = None
    type_sanction: str | None = None
    date_notification_degre: datetime | None = None
    date_convocation_epl: datetime | None = None
    date_reelle_epl: datetime | None = None
    date_notification_finale: datetime | None = None
    observations_rh: str | None = None
    cloturer: bool = False

def suivi_form(db,id):
    d=db.execute(text("SELECT * FROM consulteo.v_suivi_dossiers WHERE id=:id"),{"id":id}).mappings().first()
    if not d: raise HTTPException(404,"Dossier introuvable.")
    d=dict(d)
    extra=db.execute(text("SELECT faute_qualifiee,date_debut_mise_a_pied,date_fin_mise_a_pied,resultat_epl FROM consulteo.sanction_decisions WHERE dossier_id=:id"),{"id":id}).mappings().first()
    d.update(dict(extra) if extra else {})
    d["reception_demande"]=bool(d["date_reception_rh"])
    h=holidays_for(db)
    j=d["date_demande"]
    d["echeance_remise_demex"]=deadline(j,1,"jours",h)
    d["echeance_reponse_demex"]=deadline(j,4,"jours",h)
    d["echeance_epl"]=deadline(d["date_convocation_epl"],72,"heures",h) if d["date_convocation_epl"] else None
    # Expose the potential J+6 due date even before the HRO saves a decision.
    # The actual notification due date and KPIs remain conditional on the saved decision.
    d["echeance_notification_degre"]=deadline(j,6,"jours",h)
    d["jours_feries"]=[day.isoformat() for day in sorted(h)]
    if d["decision"] in ("Sanction 1er degré","Sanction 2e degré"):
        d["echeance_notification"]=d["echeance_notification_degre"]
    elif d["decision"]=="Procédure EPL" and d["date_reelle_epl"]:
        d["echeance_notification"]=deadline(d["date_reelle_epl"],3,"jours",h)
    else:
        d["echeance_notification"]=None
    items=[("DEMEX remise",d["date_reelle_demex"],d["echeance_remise_demex"]),("Réception de réponse DEMEX",d["date_reception_reponse_demex"],d["echeance_reponse_demex"])]
    if d["decision"]=="Procédure EPL":
        items += [("Convocation EPL",d["date_convocation_epl"],deadline(j,6,"jours",h)),("EPL réalisé",d["date_reelle_epl"],d["echeance_epl"]),("Notification de la sanction",d["date_notification_finale"],d["echeance_notification"])]
    elif d["decision"] in ("Sanction 1er degré","Sanction 2e degré"):
        items += [("Notification de la sanction",d["date_notification_degre"],d["echeance_notification"])]
    now=datetime.now(TZ)
    d["kpis"]=[dict(libelle=s,date_reelle=a,echeance=b,kpi=("Respecté" if a<=b else "Non respecté") if a and b else "En retard" if b and now>b else "En cours" if b else "À démarrer") for s,a,b in items]
    next_item=next(((s,b) for s,a,b in items if not a),None)
    if d["date_cloture"]: next_item=None
    elif not next_item: next_item=("Décision" if not d["decision"] else "Clôture du dossier",deadline(j,6,"jours",h))
    d["prochaine_action"]=next_item[0] if next_item else None
    d["echeance_prochaine_action"]=next_item[1] if next_item else None
    due=d["echeance_prochaine_action"]
    d["jours_retard"]=sum(1 for i in range(1,max(0,(now.date()-due.astimezone(TZ).date()).days)+1) if (due.astimezone(TZ).date()+timedelta(days=i)).weekday()<5 and due.astimezone(TZ).date()+timedelta(days=i) not in h) if due else 0
    d["alerte_delai"]="En retard" if due and now>due else "En cours" if due else "Clôturé"
    return d

@router.get("/dossiers/{id}/suivi")
def read_suivi(id:int,user=Depends(access),db:Session=Depends(get_db)):
    owner=db.execute(text("SELECT demandeur_id FROM consulteo.sanction_dossiers WHERE id=:id"),{"id":id}).scalar_one_or_none()
    if not can_read_dossier(user, owner):
        raise HTTPException(404,"Dossier introuvable.")
    return suivi_form(db,id)

@router.put("/dossiers/{id}/suivi")
def save_suivi(id:int,payload:SuiviForm,user=Depends(rh),db:Session=Depends(get_db)):
    d=db.execute(text("SELECT * FROM consulteo.sanction_dossiers WHERE id=:id FOR UPDATE"),{"id":id}).mappings().first()
    if not d or d["date_cloture"]: raise HTTPException(409,"Dossier indisponible ou clôturé.")
    p=payload.model_dump()
    previous=suivi_form(db,id)
    immutable=["date_reelle_demex","date_reception_reponse_demex","faute_qualifiee","decision","type_sanction","date_notification_degre","date_convocation_epl","date_reelle_epl","resultat_epl","date_notification_finale","date_debut_mise_a_pied","date_fin_mise_a_pied"]
    if previous.get("faute_qualifiee") is not None:
        immutable.append("analyse_reponse")
    if previous.get("reception_demande") and not p["reception_demande"]:
        raise HTTPException(409,"La réception de la demande est déjà validée.")
    for key in immutable:
        old=previous.get(key)
        if old is None or old=="": continue
        new=p.get(key)
        if key=="type_sanction" and p["decision"]=="Procédure EPL": new=p["resultat_epl"]
        if isinstance(old,datetime) and isinstance(new,datetime):
            equal=old.replace(second=0,microsecond=0)==new.replace(second=0,microsecond=0)
        else: equal=old==new
        if not equal: raise HTTPException(409,"Étape déjà validée : "+key+" ne peut plus être modifié.")
        p[key]=old
    if p["faute_qualifiee"] is False:
        p.update(decision="Sans sanction",type_sanction=None,resultat_epl=None,date_notification_degre=None,date_convocation_epl=None,date_reelle_epl=None,date_notification_finale=None,date_debut_mise_a_pied=None,date_fin_mise_a_pied=None,cloturer=True)
    if p["faute_qualifiee"] is not None and (not p["date_reception_reponse_demex"] or not (p["analyse_reponse"] or "").strip()): raise HTTPException(422,"Renseignez la réponse DEMEX et son analyse.")
    if p["date_reelle_demex"] and not (p["reception_demande"] or d["date_reception_rh"]): raise HTTPException(422,"Confirmez la réception de la demande.")
    if p["resultat_epl"] and (p["resultat_epl"] not in ("Mise à pied","Licenciement avec préavis","Licenciement sans préavis") or not p["date_reelle_epl"] or p["decision"]!="Procédure EPL"): raise HTTPException(422,"Résultat EPL invalide.")
    if p["decision"]=="Procédure EPL": p["type_sanction"]=p["resultat_epl"]
    if p["decision"] in ("Sanction 1er degré","Sanction 2e degré") and p["type_sanction"] not in ((None,"Avertissement oral","Avertissement écrit","Blâme","Mise à pied") if p["decision"]=="Sanction 2e degré" else (None,"Avertissement oral","Avertissement écrit","Blâme")): raise HTTPException(422,"Sanction directe invalide.")
    direct_notified = p["decision"] in ("Sanction 1er degré","Sanction 2e degré") and bool(p["date_notification_degre"] and p["type_sanction"])
    epl_notified = p["decision"]=="Procédure EPL" and bool(p["date_notification_finale"] and p["resultat_epl"])
    # Closure is derived on the server; clients need not request it separately.
    if direct_notified or epl_notified:
        p["cloturer"]=True
    if p["type_sanction"]=="Mise à pied":
        a,b=p["date_debut_mise_a_pied"],p["date_fin_mise_a_pied"]
        if a and b and b<a: raise HTTPException(422,"Dates de mise à pied invalides.")
        if (p["cloturer"] or (p["decision"]=="Sanction 2e degré" and p["date_notification_degre"])) and not (a and b): raise HTTPException(422,"Renseignez les dates de mise à pied.")
    if p["decision"] and p["decision"] not in DECISIONS: raise HTTPException(422,"Décision invalide.")
    if p["type_sanction"] and p["type_sanction"] not in SANCTION_TYPES: raise HTTPException(422,"Type de sanction invalide.")
    date_labels = {
        "date_reelle_demex": "Remise DEMEX",
        "date_reception_reponse_demex": "Réception de réponse DEMEX",
        "date_convocation_epl": "Convocation EPL",
        "date_reelle_epl": "EPL réalisé",
        "date_notification_degre": "Notification de la sanction",
        "date_notification_finale": "Notification finale",
    }
    now = datetime.now(TZ)
    for key,value in p.items():
        if not isinstance(value,datetime):
            continue
        label = date_labels.get(key, key)
        if value.tzinfo is None or value.utcoffset() is None:
            raise HTTPException(422,f"{label} : précisez une date avec fuseau horaire.")
        # A planned convocation can be registered in advance. Actual events cannot.
        if key != "date_convocation_epl" and value > now:
            raise HTTPException(422,f"{label} : la date réelle ne peut pas être future.")
    if p["date_reception_reponse_demex"] and (not p["date_reelle_demex"] or p["date_reception_reponse_demex"]<p["date_reelle_demex"]): raise HTTPException(422,"La réponse doit suivre la remise DEMEX.")
    if p["date_reelle_epl"] and (not p["date_convocation_epl"] or p["date_reelle_epl"]<p["date_convocation_epl"]): raise HTTPException(422,"L’EPL doit suivre la convocation.")
    if p["date_notification_finale"] and (not p["date_reelle_epl"] or p["date_notification_finale"]<p["date_reelle_epl"]): raise HTTPException(422,"La notification finale doit suivre l’EPL.")
    if p["cloturer"] and not (p["decision"]=="Sans sanction" or p["decision"] in ("Sanction 1er degré","Sanction 2e degré") and p["date_notification_degre"] and p["type_sanction"] or p["decision"]=="Procédure EPL" and p["date_notification_finale"] and p["type_sanction"]): raise HTTPException(422,"Complétez la décision et la notification applicable avant clôture.")
    p["id"]=id
    db.execute(text("""INSERT INTO consulteo.sanction_demex(dossier_id,date_reelle_demex,date_reception_reponse_demex,analyse_reponse) VALUES (:id,:date_reelle_demex,:date_reception_reponse_demex,:analyse_reponse) ON CONFLICT(dossier_id) DO UPDATE SET date_reelle_demex=excluded.date_reelle_demex,date_reception_reponse_demex=excluded.date_reception_reponse_demex,analyse_reponse=excluded.analyse_reponse"""),p)
    db.execute(text("""INSERT INTO consulteo.sanction_decisions(dossier_id,decision,type_sanction,date_notification_degre,date_convocation_epl,date_reelle_epl,date_notification_finale) VALUES (:id,:decision,:type_sanction,:date_notification_degre,:date_convocation_epl,:date_reelle_epl,:date_notification_finale) ON CONFLICT(dossier_id) DO UPDATE SET decision=excluded.decision,type_sanction=excluded.type_sanction,date_notification_degre=excluded.date_notification_degre,date_convocation_epl=excluded.date_convocation_epl,date_reelle_epl=excluded.date_reelle_epl,date_notification_finale=excluded.date_notification_finale"""),p)
    db.execute(text("UPDATE consulteo.sanction_decisions SET faute_qualifiee=:faute_qualifiee,date_debut_mise_a_pied=:date_debut_mise_a_pied,date_fin_mise_a_pied=:date_fin_mise_a_pied,resultat_epl=:resultat_epl WHERE dossier_id=:id"),p)
    status="Dossier clôturé" if p["cloturer"] else "Notification de la sanction" if p["date_notification_finale"] or p["date_notification_degre"] else "EPL réalisé" if p["date_reelle_epl"] else "Convocation EPL" if p["date_convocation_epl"] else "En attente de décision" if p["analyse_reponse"] else "Réception de réponse DEMEX" if p["date_reception_reponse_demex"] else "En attente de réponse DEMEX" if p["date_reelle_demex"] else "Réception de la demande" if p["reception_demande"] or d["date_reception_rh"] else "Demande créée"
    db.execute(text("UPDATE consulteo.sanction_dossiers SET date_reception_rh=CASE WHEN :reception_demande THEN COALESCE(date_reception_rh,now()) ELSE date_reception_rh END,statut_actuel=:s,observations_rh=:observations_rh,date_retour_rh=now(),updated_at=now(),date_cloture=CASE WHEN :cloturer THEN now() ELSE date_cloture END WHERE id=:id"),dict(**p,s=status))
    history(db,id,user,d["statut_actuel"],status,p["observations_rh"])
    result=suivi_form(db,id)
    db.execute(text("UPDATE consulteo.sanction_demex SET echeance_remise_demex=:a,echeance_reponse_demex=:b WHERE dossier_id=:id"),dict(id=id,a=result["echeance_remise_demex"],b=result["echeance_reponse_demex"]))
    db.execute(text("UPDATE consulteo.sanction_decisions SET echeance_epl=:a,echeance_notification=:b WHERE dossier_id=:id"),dict(id=id,a=result["echeance_epl"],b=result["echeance_notification"]))
    db.commit()
    return result
