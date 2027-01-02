"""Directory identities: only unique matricules; no name-based authorization."""
from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

SUPPORT_LEVELS={"SUPPORT","SUPPORT COMETE","COMEX"}
IDENTITY_FIELDS=("matricule","nom_prenoms","fonction","niveau","client","matricule_superieur","superieur_hierarchique","rattachement","statut")
PROFILE_FIELDS=IDENTITY_FIELDS+("matricule_groupe","date_embauche","statut_en_cours","type_recrutement","sexe","etat_collaborateur","direction","poles","classification","email_yas","mails_connecteo","fonction_precedent1","fonction_precedent2","fonction_precedent3","fonction_precedent4","flotte","numero_mvola","numero_ramassage","contact_personnel","date_naissance","lieu_naissance","cin","date_cin","lieu_ramassage","lieu_travail","adresse_actuelle","adresse_mail_perso","situation_matrimoniale","nom_conjoint_legitime","date_mariage_civile","numero_cnaps","contact_urgence","contact_urgence_numero","diplomes_obtenus","domaine_etude","diplomes_obtenus2","domaine_etude2","diplomes_obtenus3","autre_domaine","formation1","formation2","formation3","langues1","niveau_langue1","langues2","niveau_langue2","autres_langues","niveau_langue3","dialecte","niveau_dialecte")+tuple(k for i in range(1,7) for k in (f"enfant{i}",f"date_naissance_enfant{i}",f"sexe_enfant{i}"))
TEAM_FIELDS=("matricule","nom_prenoms","fonction","niveau","client","rattachement","statut","matricule_superieur","superieur_hierarchique")

def normalize(value):
    return " ".join(str(value or "").strip().upper().split())

def role_from_level(level):
    level=normalize(level)
    if not level: raise HTTPException(409,"Niveau non renseigné : contactez le RH.")
    if level=="CSA": return "collaborateur"
    if level in SUPPORT_LEVELS: return "support"
    return "production"

def lookup(db, matricule, personal=False):
    fields=PROFILE_FIELDS if personal else IDENTITY_FIELDS
    # Fields are fixed in source code, never obtained from a request.
    try:
        rows=db.execute(text("SELECT "+",".join(fields)+" FROM public.base WHERE upper(btrim(matricule))=:m LIMIT 2"),{"m":normalize(matricule)}).mappings().all()
    except SQLAlchemyError as error:
        raise HTTPException(503,"Référentiel des collaborateurs indisponible.") from error
    if len(rows)!=1: raise HTTPException(404 if not rows else 409,"Matricule introuvable ou non unique.")
    result=dict(rows[0]);result["matricule"]=normalize(result["matricule"])
    return result

def allowed_target(actor, target):
    if role_from_level(actor.get("niveau")) not in ("production","support"): return False
    if normalize(actor.get("matricule"))==normalize(target.get("matricule")): return False
    if normalize(actor.get("matricule")) and normalize(target.get("matricule_superieur"))==normalize(actor.get("matricule")): return True
    # Managers share access to CSA in the same nonempty client, not to peers.
    return (role_from_level(actor.get("niveau"))=="production" and normalize(target.get("niveau"))=="CSA"
            and bool(normalize(actor.get("client"))) and normalize(actor.get("client"))==normalize(target.get("client")))

def team_members(db, actor):
    if role_from_level(actor.get("niveau")) not in ("production","support"): return []
    try:
        rows=db.execute(text("""
            SELECT """+",".join(TEAM_FIELDS)+""" FROM public.base b
            WHERE upper(btrim(b.matricule))<>:m AND
              (upper(btrim(b.matricule_superieur))=:m OR
               (:manager AND :client<>'' AND upper(btrim(b.niveau))='CSA'
                 AND regexp_replace(upper(btrim(b.client)), '\\s+', ' ', 'g')=:client))
              AND (SELECT count(*) FROM public.base c WHERE upper(btrim(c.matricule))=upper(btrim(b.matricule)))=1
            ORDER BY b.nom_prenoms,b.matricule
        """),{"m":normalize(actor["matricule"]),"manager":role_from_level(actor["niveau"])=="production","client":normalize(actor.get("client"))}).mappings().all()
        return [dict(r) for r in rows]
    except SQLAlchemyError as error:
        raise HTTPException(503,"Référentiel des collaborateurs indisponible.") from error

def permitted_matricules(db,user):
    if not user.get("directory_managed"): return None
    actor=lookup(db,user["matricule"])
    if user["role"]=="collaborateur": return {actor["matricule"]}
    return {actor["matricule"],*(normalize(r["matricule"]) for r in team_members(db,actor))}

def require_team_target(db,user,matricule,allow_self=False):
    if not user.get("directory_managed"): return
    actor=lookup(db,user["matricule"])
    target=lookup(db,matricule)
    if allow_self and actor["matricule"]==target["matricule"]: return
    if not allowed_target(actor,target): raise HTTPException(404,"Collaborateur hors de votre périmètre.")
