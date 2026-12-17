from datetime import date
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session
from auth import require_role
from database import get_db, engine

router = APIRouter(prefix="/sanction-rh", tags=["Sanction RH"])
access = require_role("production", "support", "rh")
rh = require_role("rh")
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
            SELECT d.*, m.date_reelle_demex,m.echeance_remise_demex,m.date_reception_reponse_demex,
            m.echeance_reponse_demex,m.analyse_reponse,s.decision,s.type_sanction,s.date_notification_degre,
            s.date_convocation_epl,s.echeance_epl,s.date_reelle_epl,s.echeance_notification,s.date_notification_finale,
            NULL::text AS prochaine_action,NULL::timestamptz AS echeance_prochaine_action,
            NULL::integer AS jours_retard,NULL::text AS alerte_delai
            FROM sanction_rh.dossiers d LEFT JOIN sanction_rh.demex m ON m.dossier_id=d.id
            LEFT JOIN sanction_rh.decisions s ON s.dossier_id=d.id"""))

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

class Creation(BaseModel):
    matricule: str = Field(min_length=1,max_length=50)
    description_faits: str = Field(min_length=1,max_length=20000)
    date_faits: date | None = None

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
    cols = "*" if user["role"]=="rh" else "id,ref_dossier,date_demande,demandeur,matricule,nom_prenoms,fonction,service,description_faits,date_faits,statut_actuel,date_retour_rh,date_cloture,updated_at"
    where = "" if user["role"]=="rh" else " WHERE demandeur_id=:uid"
    return [dict(r) for r in db.execute(text("SELECT "+cols+" FROM sanction_rh.v_suivi_dossiers"+where+" ORDER BY id DESC"),{"uid":int(user["user_id"])}).mappings()]

@router.post("/dossiers",status_code=201)
def create(payload: Creation,user=Depends(access),db: Session=Depends(get_db)):
    b=lookup(db,payload.matricule)
    if not payload.description_faits.strip():
        raise HTTPException(422,"Description obligatoire.")
    row=db.execute(text("""INSERT INTO sanction_rh.dossiers(demandeur_id,demandeur,matricule,nom_prenoms,fonction,service,date_faits,description_faits)
        VALUES (:uid,:u,:matricule,:nom_prenoms,:fonction,:service,:faits,:description) RETURNING id"""),
        dict(**b,uid=int(user["user_id"]),u=user["username"],faits=payload.date_faits,description=payload.description_faits.strip())).scalar_one()
    ref=db.execute(text("""UPDATE sanction_rh.dossiers SET ref_dossier='SAN-'||to_char(date_demande AT TIME ZONE 'Indian/Antananarivo','YYYY')||'-'||lpad(id::text,greatest(4,length(id::text)),'0') WHERE id=:id RETURNING ref_dossier"""),{"id":row}).scalar_one()
    history(db,row,user,None,STEPS[0])
    db.commit()
    return {"id":row,"ref_dossier":ref}

@router.get("/dossiers/{id}/historique")
def timeline(id:int,user=Depends(access),db:Session=Depends(get_db)):
    owner=db.execute(text("SELECT demandeur_id FROM sanction_rh.dossiers WHERE id=:id"),{"id":id}).scalar_one_or_none()
    if owner is None or (user["role"]!="rh" and owner!=int(user["user_id"])):
        raise HTTPException(404,"Dossier introuvable.")
    cols="*" if user["role"]=="rh" else "id,nouveau_statut,date_action"
    return [dict(r) for r in db.execute(text("SELECT "+cols+" FROM sanction_rh.historique WHERE dossier_id=:id ORDER BY id"),{"id":id}).mappings()]

@router.put("/dossiers/{id}/retour")
def update(id:int,payload:Retour,user=Depends(rh),db:Session=Depends(get_db)):
    old=db.execute(text("SELECT statut_actuel FROM sanction_rh.dossiers WHERE id=:id FOR UPDATE"),{"id":id}).scalar_one_or_none()
    if old is None: raise HTTPException(404,"Dossier introuvable.")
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
