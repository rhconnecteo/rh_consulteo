from datetime import date, datetime, timedelta, time
from zoneinfo import ZoneInfo
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session
from auth import require_role
from database import get_db, engine

router = APIRouter(prefix="/sanction-rh", tags=["Sanction RH"])
access = require_role("production", "support", "rh", "hro_sanction")
rh = require_role("hro_sanction")
STEPS = ["Demande créée", "Réception de la demande", "DEMEX remise", "En attente de réponse DEMEX", "Réception de réponse DEMEX", "Analyse de la réponse", "En attente de décision", "Convocation EPL", "EPL réalisé", "Notification de la sanction", "Dossier clôturé"]
DECISIONS = ["Sans sanction", "Sanction 1er degré", "Sanction 2e degré", "Procédure EPL"]

def init_sanctions():
    with engine.begin() as db:
        db.execute(text("CREATE SCHEMA IF NOT EXISTS sanction_rh"))
        db.execute(text("""CREATE TABLE IF NOT EXISTS sanction_rh.dossiers (
            id BIGSERIAL PRIMARY KEY, ref_dossier TEXT UNIQUE,
            demandeur_id BIGINT NOT NULL, demandeur TEXT NOT NULL,
            matricule TEXT NOT NULL, nom_prenoms TEXT NOT NULL, fonction TEXT, service TEXT,
            date_faits DATE, description_faits TEXT NOT NULL,
            date_demande TIMESTAMPTZ NOT NULL DEFAULT now(),
            statut_actuel TEXT NOT NULL DEFAULT 'Demande créée',
            date_reception_rh TIMESTAMPTZ, date_retour_rh TIMESTAMPTZ,
            observations_rh TEXT, date_cloture TIMESTAMPTZ, updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )"""))
        db.execute(text("""CREATE TABLE IF NOT EXISTS sanction_rh.demex (
            dossier_id BIGINT PRIMARY KEY REFERENCES sanction_rh.dossiers(id),
            date_reelle_demex TIMESTAMPTZ, echeance_remise_demex TIMESTAMPTZ,
            date_reception_reponse_demex TIMESTAMPTZ, echeance_reponse_demex TIMESTAMPTZ,
            analyse_reponse TEXT
        )"""))
        db.execute(text("""CREATE TABLE IF NOT EXISTS sanction_rh.decisions (
            dossier_id BIGINT PRIMARY KEY REFERENCES sanction_rh.dossiers(id),
            decision TEXT, type_sanction TEXT, date_notification_degre TIMESTAMPTZ,
            date_convocation_epl TIMESTAMPTZ, echeance_epl TIMESTAMPTZ, date_reelle_epl TIMESTAMPTZ,
            echeance_notification TIMESTAMPTZ, date_notification_finale TIMESTAMPTZ
        )"""))
        db.execute(text("""CREATE TABLE IF NOT EXISTS sanction_rh.historique (
            id BIGSERIAL PRIMARY KEY, dossier_id BIGINT NOT NULL REFERENCES sanction_rh.dossiers(id),
            utilisateur_id BIGINT NOT NULL, utilisateur TEXT NOT NULL,
            ancien_statut TEXT, nouveau_statut TEXT NOT NULL, commentaire TEXT,
            date_action TIMESTAMPTZ NOT NULL DEFAULT now()
        )"""))
        db.execute(text("""CREATE OR REPLACE VIEW sanction_rh.v_suivi_dossiers AS
            SELECT d.id,d.ref_dossier,d.demandeur_id,d.demandeur,d.matricule,d.nom_prenoms,d.fonction,d.service,
            d.date_faits,d.description_faits,d.date_demande,d.statut_actuel,d.date_reception_rh,d.date_retour_rh,
            d.observations_rh,d.date_cloture,d.updated_at, m.date_reelle_demex,m.echeance_remise_demex,m.date_reception_reponse_demex,
            m.echeance_reponse_demex,m.analyse_reponse,s.decision,s.type_sanction,s.date_notification_degre,
            s.date_convocation_epl,s.echeance_epl,s.date_reelle_epl,s.echeance_notification,s.date_notification_finale,
            NULL::text AS prochaine_action,NULL::timestamptz AS echeance_prochaine_action,
            NULL::integer AS jours_retard,NULL::text AS alerte_delai
            FROM sanction_rh.dossiers d LEFT JOIN sanction_rh.demex m ON m.dossier_id=d.id
            LEFT JOIN sanction_rh.decisions s ON s.dossier_id=d.id"""))

        db.execute(text("INSERT INTO app_roles(code,label) VALUES ('hro_sanction','HRO – Suivi des sanctions') ON CONFLICT (code) DO NOTHING"))
        db.execute(text("ALTER TABLE sanction_rh.dossiers ADD COLUMN IF NOT EXISTS procedure_code TEXT"))
        db.execute(text("ALTER TABLE sanction_rh.dossiers ADD COLUMN IF NOT EXISTS type_faits TEXT, ADD COLUMN IF NOT EXISTS autre_type_faits TEXT, ADD COLUMN IF NOT EXISTS recidive BOOLEAN NOT NULL DEFAULT false"))
        db.execute(text("CREATE TABLE IF NOT EXISTS sanction_rh.jours_feries (jour DATE PRIMARY KEY, libelle TEXT NOT NULL)"))
        db.execute(text("""CREATE TABLE IF NOT EXISTS sanction_rh.suivi_etapes (
            dossier_id BIGINT REFERENCES sanction_rh.dossiers(id), ordre INTEGER, libelle TEXT NOT NULL,
            ancre INTEGER NOT NULL, delai INTEGER NOT NULL, unite TEXT NOT NULL,
            echeance TIMESTAMPTZ, date_reelle TIMESTAMPTZ, commentaire TEXT, utilisateur TEXT,
            PRIMARY KEY(dossier_id,ordre))"""))
        db.execute(text("""CREATE OR REPLACE VIEW sanction_rh.v_kpi_sanctions AS
            SELECT e.*, d.procedure_code, d.ref_dossier,
            CASE WHEN e.echeance IS NULL THEN 'À démarrer'
            WHEN e.date_reelle IS NOT NULL THEN CASE WHEN e.date_reelle <= e.echeance THEN 'Respecté' ELSE 'Non respecté' END
            WHEN now()>e.echeance THEN 'En retard'
            WHEN EXISTS(SELECT 1 FROM sanction_rh.suivi_etapes p WHERE p.dossier_id=e.dossier_id AND p.ordre<e.ordre AND p.date_reelle IS NULL) THEN 'À démarrer'
            ELSE 'En cours' END AS kpi
            FROM sanction_rh.suivi_etapes e JOIN sanction_rh.dossiers d ON d.id=e.dossier_id"""))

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
    db.execute(text("""INSERT INTO sanction_rh.historique(dossier_id,utilisateur_id,utilisateur,ancien_statut,nouveau_statut,commentaire)
        VALUES (:id,:uid,:u,:old,:new,:comment)"""),dict(id=dossier,uid=int(user["user_id"]),u=user["username"],old=old,new=new,comment=comment))

@router.get("/collaborateur/{matricule}")
def collaborator(matricule: str, user=Depends(access), db: Session=Depends(get_db)):
    return lookup(db,matricule)

@router.get("/dossiers")
def dossiers(user=Depends(access), db: Session=Depends(get_db)):
    cols = "*" if user["role"]=="hro_sanction" else "id,ref_dossier,date_demande,demandeur,matricule,nom_prenoms,fonction,service,description_faits,date_faits,statut_actuel,date_retour_rh,date_cloture,updated_at"
    where = "" if user["role"]=="hro_sanction" else " WHERE demandeur_id=:uid"
    return [dict(r) for r in db.execute(text("SELECT "+cols+", (SELECT d.type_faits FROM sanction_rh.dossiers d WHERE d.id=v.id) AS type_faits, (SELECT d.autre_type_faits FROM sanction_rh.dossiers d WHERE d.id=v.id) AS autre_type_faits, (SELECT d.recidive FROM sanction_rh.dossiers d WHERE d.id=v.id) AS recidive FROM sanction_rh.v_suivi_dossiers v"+where+" ORDER BY id DESC"),{"uid":int(user["user_id"])}).mappings()]

@router.post("/dossiers",status_code=201)
def create(payload: Creation,user=Depends(access),db: Session=Depends(get_db)):
    if payload.type_faits not in FACT_TYPES:
        raise HTTPException(422,"Type de faits invalide.")
    if payload.type_faits == "Autres" and not (payload.autre_type_faits or "").strip():
        raise HTTPException(422,"Précisez le type de faits.")
    if payload.date_faits > datetime.now(TZ).date():
        raise HTTPException(422,"La date d’incident ne peut pas être future.")
    b=lookup(db,payload.matricule)
    if not payload.description_faits.strip():
        raise HTTPException(422,"Description obligatoire.")
    row=db.execute(text("""INSERT INTO sanction_rh.dossiers(demandeur_id,demandeur,matricule,nom_prenoms,fonction,service,date_faits,description_faits,type_faits,autre_type_faits,recidive)
        VALUES (:uid,:u,:matricule,:nom_prenoms,:fonction,:service,:faits,:description,:type_faits,:autre,:recidive) RETURNING id"""),
        dict(**b,uid=int(user["user_id"]),u=user["username"],faits=payload.date_faits,description=payload.description_faits.strip(),type_faits=payload.type_faits,autre=(payload.autre_type_faits or "").strip() if payload.type_faits=="Autres" else None,recidive=payload.recidive)).scalar_one()
    ref=db.execute(text("""UPDATE sanction_rh.dossiers SET ref_dossier='SAN-'||to_char(date_demande AT TIME ZONE 'Indian/Antananarivo','YYYY')||'-'||lpad(id::text,greatest(4,length(id::text)),'0') WHERE id=:id RETURNING ref_dossier"""),{"id":row}).scalar_one()
    history(db,row,user,None,STEPS[0])
    db.commit()
    return {"id":row,"ref_dossier":ref}

@router.get("/dossiers/{id}/historique")
def timeline(id:int,user=Depends(access),db:Session=Depends(get_db)):
    owner=db.execute(text("SELECT demandeur_id FROM sanction_rh.dossiers WHERE id=:id"),{"id":id}).scalar_one_or_none()
    if owner is None or (user["role"]!="hro_sanction" and owner!=int(user["user_id"])):
        raise HTTPException(404,"Dossier introuvable.")
    cols="*" if user["role"]=="hro_sanction" else "id,nouveau_statut,date_action"
    return [dict(r) for r in db.execute(text("SELECT "+cols+" FROM sanction_rh.historique WHERE dossier_id=:id ORDER BY id"),{"id":id}).mappings()]

@router.put("/dossiers/{id}/retour")
def update(id:int,payload:Retour,user=Depends(rh),db:Session=Depends(get_db)):
    old=db.execute(text("SELECT statut_actuel FROM sanction_rh.dossiers WHERE id=:id FOR UPDATE"),{"id":id}).scalar_one_or_none()
    if old is None: raise HTTPException(404,"Dossier introuvable.")
    if db.execute(text("SELECT procedure_code FROM sanction_rh.dossiers WHERE id=:id"),{"id":id}).scalar_one():
        raise HTTPException(409,"Utilisez le suivi des étapes de la procédure.")
    if old==STEPS[-1]: raise HTTPException(409,"Dossier clôturé.")
    if payload.statut not in STEPS[1:] or (payload.decision and payload.decision not in DECISIONS):
        raise HTTPException(422,"Retour ou décision invalide.")
    if payload.type_sanction is not None and payload.type_sanction not in SANCTION_TYPES:
        raise HTTPException(422,"Type de sanction invalide.")
    p={"id":id,"s":payload.statut,"obs":payload.observations}
    db.execute(text("""UPDATE sanction_rh.dossiers SET statut_actuel=:s,date_retour_rh=now(),updated_at=now(),
        observations_rh=:obs,date_reception_rh=CASE WHEN :s='Réception de la demande' THEN coalesce(date_reception_rh,now()) ELSE date_reception_rh END,
        date_cloture=CASE WHEN :s='Dossier clôturé' THEN now() ELSE date_cloture END WHERE id=:id"""),p)
    db.execute(text("INSERT INTO sanction_rh.demex(dossier_id) VALUES (:id) ON CONFLICT DO NOTHING"),p)
    db.execute(text("""UPDATE sanction_rh.demex SET date_reelle_demex=CASE WHEN :s='DEMEX remise' THEN coalesce(date_reelle_demex,now()) ELSE date_reelle_demex END,
        date_reception_reponse_demex=CASE WHEN :s='Réception de réponse DEMEX' THEN coalesce(date_reception_reponse_demex,now()) ELSE date_reception_reponse_demex END,
        analyse_reponse=coalesce(:analyse,analyse_reponse) WHERE dossier_id=:id"""),dict(**p,analyse=payload.analyse))
    db.execute(text("INSERT INTO sanction_rh.decisions(dossier_id) VALUES (:id) ON CONFLICT DO NOTHING"),p)
    db.execute(text("""UPDATE sanction_rh.decisions SET decision=coalesce(:decision,decision),type_sanction=coalesce(:type,type_sanction),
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
    return set(db.execute(text("SELECT jour FROM sanction_rh.jours_feries")).scalars())

class ProcedureChoice(BaseModel):
    code: str
class StepCompletion(BaseModel):
    commentaire: str = Field(default="",max_length=20000)
    type_sanction: str | None = None
class Holiday(BaseModel):
    jour: date
    libelle: str = Field(min_length=1,max_length=200)

@router.get("/jours-feries")
def holidays(user=Depends(rh),db:Session=Depends(get_db)):
    return [dict(r) for r in db.execute(text("SELECT * FROM sanction_rh.jours_feries ORDER BY jour")).mappings()]

@router.post("/jours-feries")
def add_holiday(payload:Holiday,user=Depends(rh),db:Session=Depends(get_db)):
    db.execute(text("INSERT INTO sanction_rh.jours_feries VALUES (:jour,:libelle) ON CONFLICT(jour) DO UPDATE SET libelle=excluded.libelle"),payload.model_dump())
    db.commit()
    return {"ok":True}

@router.get("/kpi")
def kpi(user=Depends(rh),db:Session=Depends(get_db)):
    return [dict(r) for r in db.execute(text("SELECT procedure_code,libelle,kpi,count(*) AS nombre FROM sanction_rh.v_kpi_sanctions GROUP BY 1,2,3 ORDER BY 1,2,3")).mappings()]

@router.get("/dossiers/{id}/etapes")
def get_steps(id:int,user=Depends(access),db:Session=Depends(get_db)):
    d=db.execute(text("SELECT demandeur_id,procedure_code FROM sanction_rh.dossiers WHERE id=:id"),{"id":id}).mappings().first()
    if not d or (user["role"]!="hro_sanction" and d["demandeur_id"]!=int(user["user_id"])): raise HTTPException(404,"Dossier introuvable.")
    cols="*" if user["role"]=="hro_sanction" else "ordre,libelle,echeance,date_reelle,kpi"
    return {"procedure":d["procedure_code"],"etapes":[dict(r) for r in db.execute(text("SELECT "+cols+" FROM sanction_rh.v_kpi_sanctions WHERE dossier_id=:id ORDER BY ordre"),{"id":id}).mappings()]}

@router.post("/dossiers/{id}/procedure")
def choose(id:int,payload:ProcedureChoice,user=Depends(rh),db:Session=Depends(get_db)):
    d=db.execute(text("SELECT * FROM sanction_rh.dossiers WHERE id=:id FOR UPDATE"),{"id":id}).mappings().first()
    if not d: raise HTTPException(404,"Dossier introuvable.")
    if d["procedure_code"] or d["date_cloture"] or d["statut_actuel"]!="Demande créée": raise HTTPException(409,"Dossier déjà engagé : historique conservé.")
    if payload.code not in PROCEDURES: raise HTTPException(422,"Procédure invalide.")
    holidays=holidays_for(db)
    for i,(label,anchor,n,unit) in enumerate(PROCEDURES[payload.code],1):
        db.execute(text("""INSERT INTO sanction_rh.suivi_etapes(dossier_id,ordre,libelle,ancre,delai,unite,echeance)
            VALUES (:id,:i,:label,:anchor,:n,:unit,:due)"""),dict(id=id,i=i,label=label,anchor=anchor,n=n,unit=unit,due=deadline(d["date_demande"],n,unit,holidays) if anchor==0 else None))
    db.execute(text("UPDATE sanction_rh.dossiers SET procedure_code=:code,updated_at=now() WHERE id=:id"),dict(id=id,code=payload.code))
    history(db,id,user,d["statut_actuel"],d["statut_actuel"],"Procédure : "+payload.code)
    db.commit()
    return {"ok":True}

@router.post("/dossiers/{id}/etapes/{ordre}")
def complete(id:int,ordre:int,payload:StepCompletion,user=Depends(rh),db:Session=Depends(get_db)):
    d=db.execute(text("SELECT * FROM sanction_rh.dossiers WHERE id=:id FOR UPDATE"),{"id":id}).mappings().first()
    if not d or not d["procedure_code"] or d["date_cloture"]: raise HTTPException(409,"Dossier indisponible.")
    e=db.execute(text("SELECT * FROM sanction_rh.suivi_etapes WHERE dossier_id=:id AND date_reelle IS NULL ORDER BY ordre LIMIT 1"),{"id":id}).mappings().first()
    if not e or e["ordre"]!=ordre: raise HTTPException(409,"Respectez l’ordre des étapes.")
    if payload.type_sanction and payload.type_sanction not in SANCTION_TYPES: raise HTTPException(422,"Type invalide.")
    now=datetime.now(TZ)
    db.execute(text("UPDATE sanction_rh.suivi_etapes SET date_reelle=:now,commentaire=:obs,utilisateur=:u WHERE dossier_id=:id AND ordre=:ordre"),dict(id=id,ordre=ordre,now=now,obs=payload.commentaire,u=user["username"]))
    for p in db.execute(text("SELECT * FROM sanction_rh.suivi_etapes WHERE dossier_id=:id AND ancre=:ordre"),dict(id=id,ordre=ordre)).mappings():
        db.execute(text("UPDATE sanction_rh.suivi_etapes SET echeance=:due WHERE dossier_id=:id AND ordre=:i"),dict(id=id,i=p["ordre"],due=deadline(now,p["delai"],p["unite"],holidays_for(db))))
    if payload.type_sanction:
        db.execute(text("INSERT INTO sanction_rh.decisions(dossier_id,type_sanction) VALUES (:id,:type) ON CONFLICT(dossier_id) DO UPDATE SET type_sanction=excluded.type_sanction"),dict(id=id,type=payload.type_sanction))
    closed=ordre==len(PROCEDURES[d["procedure_code"]])
    status="Dossier clôturé" if closed else e["libelle"]
    db.execute(text("UPDATE sanction_rh.dossiers SET statut_actuel=:s,date_retour_rh=:now,updated_at=:now,date_cloture=CASE WHEN :closed THEN :now ELSE date_cloture END WHERE id=:id"),dict(id=id,s=status,now=now,closed=closed))
    history(db,id,user,d["statut_actuel"],status,payload.commentaire)
    db.commit()
    return {"ok":True}
