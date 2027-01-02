"""Validated, transactional replacement of the shared public.base directory."""
import hashlib
import io
import json
import re
import unicodedata
import uuid
import zipfile
from collections import Counter
from datetime import date, datetime
from decimal import Decimal
from pathlib import PurePosixPath

from fastapi import HTTPException
from openpyxl import load_workbook
from openpyxl.utils import column_index_from_string, get_column_letter
from sqlalchemy import text

from system.directory import normalize, role_from_level, normalize_level

MAX_FILE_BYTES=16*1024*1024
MAX_UNCOMPRESSED_BYTES=160*1024*1024
MAX_ROWS=50000
MAX_COLUMNS=column_index_from_string("CE")
# Explicit Excel coordinates: do not shift data if a column is missing.
COLUMN_MAP=(
    ("A", "matricule_groupe", "Matricule Groupe"),
    ("B", "matricule", "Matricule"),
    ("C", "date_embauche", "Date d'embauche"),
    ("D", "statut", "Statut"),
    ("E", "statut_en_cours", "Statut en cours"),
    ("F", "type_recrutement", "Type de recrutement"),
    ("G", "fpr", "FPR"),
    ("H", "date_fin_preavis_pp_pe", "Date fin preavis/ PP / PE"),
    ("I", "date_depart", "Date de Départ"),
    ("J", "motif_debauche", "Motif de débauche"),
    ("K", "raison_depart", "Raison de départ"),
    ("L", "sexe", "SEXE"),
    ("M", "etat_collaborateur", "Etat du collaborateur"),
    ("N", "nom_prenoms", "Nom et Prénoms"),
    ("O", "fonction", "Fonction"),
    ("P", "client", "Client"),
    ("Q", "matricule_superieur", "Matricule Supérieur"),
    ("R", "rattachement", "Rattachement"),
    ("S", "poles", "Poles"),
    ("T", "recap", "Recap"),
    ("U", "niveau", "Niveau"),
    ("V", "management", "Management"),
    ("W", "hrbp", "HRBP"),
    ("X", "login", "Login"),
    ("Y", "email_yas", "E-mail YAS"),
    ("Z", "mails_connecteo", "Mails connecteo"),
    ("AA", "flotte", "Flotte"),
    ("AB", "numero_mvola", "Numero Mvola"),
    ("AC", "numero_ramassage", "Numero Ramassage"),
    ("AD", "contact_personnel", "Contact personnel"),
    ("AE", "date_naissance", "Date de naissance"),
    ("AF", "lieu_naissance", "Lieu de Naissance"),
    ("AG", "cin", "CIN"),
    ("AH", "date_cin", "Date CIN"),
    ("AI", "lieu_ramassage", "Lieu de ramassage"),
    ("AJ", "lieu_travail", "Lieu de travail"),
    ("AK", "adresse_actuelle", "ADRESSE Actuelle"),
    ("AL", "ethnie", "Ethnie"),
    ("AM", "adresse_mail_perso", "Adresse mails perso"),
    ("AN", "situation_matrimoniale", "Situations matrimoniale"),
    ("AO", "nom_conjoint_legitime", "Nom du conjoint légitime"),
    ("AP", "date_mariage_civile", "Date de mariage civile"),
    ("AQ", "numero_cnaps", "Numéro Cnaps (CDI)"),
    ("AR", "contact_urgence", "Personne à contacter en cas d'urgence"),
    ("AS", "contact_urgence_numero", "Contact"),
    ("AT", "enfant1", "Enfant 1"),
    ("AU", "date_naissance_enfant1", "Date de naissance enfant 1"),
    ("AV", "sexe_enfant1", "Sexe 1"),
    ("AW", "enfant2", "Enfant 2"),
    ("AX", "date_naissance_enfant2", "Date de naissance enfant 2"),
    ("AY", "sexe_enfant2", "Sexe 2"),
    ("AZ", "enfant3", "Enfant 3"),
    ("BA", "date_naissance_enfant3", "Date de naissance enfant 3"),
    ("BB", "sexe_enfant3", "Sexe 3"),
    ("BC", "enfant4", "Enfant 4"),
    ("BD", "date_naissance_enfant4", "Date de naissance enfant 4"),
    ("BE", "sexe_enfant4", "Sexe 4"),
    ("BF", "enfant5", "Enfant 5"),
    ("BG", "date_naissance_enfant5", "Date de naissance enfant 5"),
    ("BH", "sexe_enfant5", "Sexe 5"),
    ("BI", "enfant6", "Enfant 6"),
    ("BJ", "date_naissance_enfant6", "Date de naissance enfant 6"),
    ("BK", "sexe_enfant6", "Sexe 6"),
    ("BL", "diplomes_obtenus", "Diplômes obtenus"),
    ("BM", "domaine_etude", "Domaine d'étude"),
    ("BN", "diplomes_obtenus2", "Diplômes obtenus 2"),
    ("BO", "domaine_etude2", "Domaine d'étude 2"),
    ("BP", "diplomes_obtenus3", "Diplômes obtenus 3"),
    ("BQ", "autre_domaine", "Autres domaine"),
    ("BR", "formation1", "Formation 1"),
    ("BS", "formation2", "Formation 2"),
    ("BT", "formation3", "Formation 3"),
    ("BU", "no_label", "No Label"),
    ("BV", "no_label2", "No Label 2"),
    ("BW", "no_label3", "No Label 3"),
    ("BX", "langues1", "Langues 1"),
    ("BY", "niveau_langue1", "Niveau 1"),
    ("BZ", "langues2", "Langues 2"),
    ("CA", "niveau_langue2", "Niveau 2"),
    ("CB", "autres_langues", "Autres langues"),
    ("CC", "niveau_langue3", "Niveau 3"),
    ("CD", "dialecte", "Dialecte"),
    ("CE", "niveau_dialecte", "Niveau 4"),
)
ALIASES={
    "matricule":("Matricule collaborateur",),
    "date_fin_preavis_pp_pe":("Date fin préavis PP PE",),
    "date_cin":("Date de CIN",),
    "situation_matrimoniale":("Situation matrimoniale",),
    "adresse_mail_perso":("Adresse mail perso","Adresse e-mail perso"),
    "numero_cnaps":("Numéro Cnaps",),
    "contact_urgence_numero":("Contact urgence","Contact urgence numéro"),
    "sexe_enfant3":("Sexe enfant 3",),
    "niveau_dialecte":("Niveau du dialecte","Niveau dialecte"),
}
LEGACY_FIELDS={
    "superieur_hierarchique","direction","cdo","niveau2","facturation","classification",
    "fonction_precedent1","fonction_precedent2","fonction_precedent3","fonction_precedent4",
    "depart_cm","reprise_apres_cm",
}
DATE_FIELDS={name for _,name,_ in COLUMN_MAP if name.startswith("date_")}
ALL_FIELDS={name for _,name,_ in COLUMN_MAP}
# Legacy columns may exist until the RH runs the separate schema cleanup.
# Never recreate them once removed. Clear their values if they still exist.
REQUIRED={"matricule","nom_prenoms","fonction","niveau"}
IDENTIFIER_FIELDS={"matricule","matricule_groupe","matricule_superieur","cin","numero_cnaps","numero_mvola","numero_ramassage","contact_personnel","contact_urgence_numero","flotte","login"}

def header_key(value):
    s=unicodedata.normalize("NFKD",str(value or "").casefold())
    return "".join(c for c in s if c.isalnum())

def fail(message,code=422):
    raise HTTPException(code,message)

def validate_archive(raw):
    if len(raw)>MAX_FILE_BYTES: fail("Fichier trop volumineux (16 Mo maximum).",413)
    try:
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            items=z.infolist()
            if len(items)>2000 or sum(i.file_size for i in items)>MAX_UNCOMPRESSED_BYTES:
                fail("Classeur trop volumineux une fois décompressé.",413)
            if any(i.flag_bits & 1 or ".." in PurePosixPath(i.filename).parts for i in items):
                fail("Classeur chiffré ou archive invalide.")
            if "[Content_Types].xml" not in z.namelist() or any("vbaProject" in i.filename for i in items):
                fail("Utilisez un classeur Excel .xlsx sans macro.")
    except (zipfile.BadZipFile,OSError):
        fail("Le fichier n'est pas un classeur .xlsx valide.")

def cell_value(cell,field,warnings):
    value=cell.value
    if value is None or isinstance(value,str) and not value.strip(): return None
    if cell.data_type=="e":
        raise ValueError("cellule Excel en erreur")
    if field in DATE_FIELDS:
        if isinstance(value,datetime): return value.date()
        if isinstance(value,date): return value
        if isinstance(value,str):
            for fmt in ("%Y-%m-%d","%d/%m/%Y","%d-%m-%Y"):
                try: return datetime.strptime(value.strip(),fmt).date()
                except ValueError: pass
        raise ValueError("date non reconnue (JJ/MM/AAAA ou AAAA-MM-JJ)")
    if isinstance(value,bool):
        value="TRUE" if value else "FALSE"
    elif isinstance(value,(int,float,Decimal)):
        if field in IDENTIFIER_FIELDS:
            if not float(value).is_integer(): raise ValueError("identifiant numérique non entier")
            if abs(value)>=10**15: raise ValueError("identifiant numérique trop long : utilisez du texte Excel")
            number=str(int(value))
            mask=str(cell.number_format or "")
            if re.fullmatch(r"0+",mask) and len(mask)>1:
                value=number.zfill(len(mask))
            else:
                warnings["identifiants_numeriques"]+=1
                value=number
        else:
            value=str(int(value)) if float(value).is_integer() else str(value)
    elif isinstance(value,(datetime,date)):
        value=value.isoformat()
    else:
        value=str(value).strip()
    if len(value)>10000 or "\x00" in value: raise ValueError("texte trop long ou caractère interdit")
    if field in {"matricule","matricule_superieur"}:
        value=normalize(value)
        if any(c.isspace() for c in value) or len(value)>50:
            raise ValueError("matricule invalide")
    if field=="niveau": value=normalize_level(value)
    if field=="management":
        value={"COLLABO":"Collabo","MC":"MC"}.get(normalize(value))
        if value is None: raise ValueError("Management doit être Collabo ou MC")
    return value

def parse_workbook(raw,sheet_name=None,header_row=1):
    validate_archive(raw)
    if not 1<=header_row<=50: fail("La ligne d'en-tête doit être comprise entre 1 et 50.")
    try:
        workbook=load_workbook(io.BytesIO(raw),read_only=True,data_only=True,keep_links=False)
        try:
            formulas=load_workbook(io.BytesIO(raw),read_only=True,data_only=False,keep_links=False)
        except Exception:
            workbook.close()
            raise
    except Exception:
        fail("Impossible de lire le classeur Excel.")
    try:
        if sheet_name and sheet_name not in workbook.sheetnames:
            fail("Onglet introuvable. Vérifiez son nom exact.")
        sheet=workbook[sheet_name] if sheet_name else workbook[workbook.sheetnames[0]]
        if (sheet.max_row or 0)>MAX_ROWS+header_row:
            fail("Le classeur dépasse la limite de 50 000 lignes.")
        # The directory contract ends at CE. Ignore all supplemental cells from CF onward.
        columns=MAX_COLUMNS
        rows=sheet.iter_rows(min_row=header_row,max_col=columns)
        formula_rows=formulas[sheet.title].iter_rows(min_row=header_row,max_col=columns)
        header=next(rows,None)
        next(formula_rows,None)
        if not header: fail("Aucun en-tête trouvé.")
        selected={}
        errors=[]
        for letter,field,label in COLUMN_MAP:
            i=column_index_from_string(letter)-1
            key=header_key(header[i].value)
            valid={header_key(x) for x in (label,field,*ALIASES.get(field,()))}
            if key not in valid:
                errors.append(f"{letter} : en-tête attendu « {label} »")
            else: selected[i]=field
        for i,cell in enumerate(header):
            if i not in selected and header_key(cell.value):
                errors.append(f"{get_column_letter(i+1)} : colonne non reconnue")
        if errors: fail("En-têtes invalides : "+" ; ".join(errors[:12]))
        warnings=Counter()
        records=[]; seen=set()
        for n,(row,formula_row) in enumerate(zip(rows,formula_rows,strict=True),start=header_row+1):
            if n>header_row+MAX_ROWS: fail("Plus de 50 000 lignes.")
            for i,(cell,formula_cell) in enumerate(zip(row,formula_row)):
                if formula_cell.data_type=="f" and cell.value is None:
                    fail(f"Ligne {n}, colonne {get_column_letter(i+1)} : formule sans résultat mémorisé. Recalculez et enregistrez Excel, ou collez les valeurs.")
            if all(c.value is None or isinstance(c.value,str) and not c.value.strip() for c in row): continue
            record={}
            for i,cell in enumerate(row):
                if i not in selected:
                    if cell.value is not None and str(cell.value).strip():
                        fail(f"Ligne {n}, colonne {get_column_letter(i+1)} : donnée sans en-tête reconnu.")
                    continue
                field=selected[i]
                try: record[field]=cell_value(cell,field,warnings)
                except (ValueError,OverflowError) as e: fail(f"Ligne {n}, colonne {get_column_letter(i+1)} : {e}.")
            missing=REQUIRED-{k for k,v in record.items() if v}
            if missing: fail(f"Ligne {n} : champs obligatoires manquants ({', '.join(sorted(missing))}).")
            if record["matricule"] in seen: fail(f"Ligne {n} : matricule en double dans Excel.")
            seen.add(record["matricule"])
            if record.get("date_depart"): warnings["dates_depart"]+=1
            try: role_from_level(record["niveau"])
            except HTTPException: fail(f"Ligne {n} : niveau invalide.")
            records.append(record)
        if not records: fail("Le classeur ne contient aucun collaborateur. Le remplacement est interdit.")
        return records, sorted(selected.values()), sheet.title, workbook.sheetnames, dict(warnings)
    except HTTPException:
        raise
    except (ValueError, OSError, zipfile.BadZipFile):
        fail("Classeur Excel incomplet ou invalide.")
    finally:
        workbook.close()
        formulas.close()

def table_columns(db):
    return {r["column_name"]:r["data_type"] for r in db.execute(text("""
        SELECT column_name,data_type FROM information_schema.columns
        WHERE table_schema='public' AND table_name='base'
    """)).mappings()}

def existing_base(db):
    columns=table_columns(db)
    if columns.get("id")!="uuid" or columns.get("matricule") not in {"text","character varying"}:
        fail("public.base doit contenir id (uuid) et matricule (texte). Vérifiez le schéma.",409)
    unknown=set(columns)-ALL_FIELDS-LEGACY_FIELDS-{"id"}
    if unknown:
        fail("Colonnes PostgreSQL non prévues : "+", ".join(sorted(unknown))+". Le remplacement est bloqué pour éviter une perte imprévue.",409)
    for field,kind in columns.items():
        if field=="id": continue
        if kind not in ({"date"} if field in DATE_FIELDS else {"text","character varying"}):
            fail(f"Type PostgreSQL incompatible pour {field} : {kind}.",409)
    old=list(db.execute(text("SELECT id::text AS id, matricule, md5(row_to_json(b)::text) AS fingerprint FROM public.base b ORDER BY id::text")).mappings())
    ids={}
    for row in old:
        m=normalize(row["matricule"])
        if m:
            if m in ids: fail("La Base PostgreSQL contient des matricules en double. Corrigez-les avant l'import.",409)
            ids[m]=row["id"]
    if any(not row["id"] for row in old) or len({r["id"] for r in old})!=len(old): fail("Identifiant UUID manquant ou dupliqué dans PostgreSQL.",409)
    return columns,old,ids

def summarize(raw,records,fields,sheet,header_row,db):
    columns,old,ids=existing_base(db)
    new={r["matricule"] for r in records}
    old_keys=set(ids)
    removed=len(old)-len(new & old_keys)
    # A changed source table or file invalidates the preview.
    digest=hashlib.sha256(raw)
    digest.update(json.dumps([sheet,header_row,sorted(columns.items()),[(r["id"],r["fingerprint"]) for r in old]],ensure_ascii=False).encode())
    roles=Counter(role_from_level(r["niveau"]) for r in records)
    absent=sorted((ALL_FIELDS|set(columns))-set(fields)-{"id"})
    return {"fingerprint":digest.hexdigest(),"avant":len(old),"apres":len(records),
            "ajouts":len(new-old_keys),"conserves":len(new & old_keys),"retraits":removed,
            "roles":dict(roles),"colonnes_importees":len(fields),
            "colonnes_ajoutees":sorted(ALL_FIELDS-set(columns)),
            "colonnes_hors_excel":absent}, columns, ids

def _identifier(value):
    # Catalog identifiers must be quoted, including names supplied by other applications.
    return '"' + value.replace('"', '""') + '"'


def ensure_references_preserved(db):
    """Allow unreferenced removals, but never cascade or null out another table's data."""
    constraints=list(db.execute(text("""
        SELECT c.oid, c.conname, ns.nspname AS schema_name, child.relname AS table_name,
               array_agg(pa.attname::text ORDER BY k.ord) AS parent_columns,
               array_agg(ca.attname::text ORDER BY k.ord) AS child_columns,
               array_agg(opns.nspname::text ORDER BY k.ord) AS operator_schemas,
               array_agg(op.oprname::text ORDER BY k.ord) AS operators
        FROM pg_constraint c
        JOIN pg_class child ON child.oid=c.conrelid
        JOIN pg_namespace ns ON ns.oid=child.relnamespace
        CROSS JOIN LATERAL unnest(c.confkey,c.conkey,c.conpfeqop)
            WITH ORDINALITY AS k(parent_attnum,child_attnum,operator_oid,ord)
        JOIN pg_attribute pa ON pa.attrelid=c.confrelid AND pa.attnum=k.parent_attnum
        JOIN pg_attribute ca ON ca.attrelid=c.conrelid AND ca.attnum=k.child_attnum
        JOIN pg_operator op ON op.oid=k.operator_oid
        JOIN pg_namespace opns ON opns.oid=op.oprnamespace
        WHERE c.contype='f' AND c.confrelid='public.base'::regclass
        GROUP BY c.oid,c.conname,ns.nspname,child.relname
        ORDER BY ns.nspname,child.relname,c.conname
    """)).mappings())
    if not constraints:
        return
    # Block concurrent modifications in referencing tables during the check and import.
    # The caller already holds a write-conflicting lock on public.base. A lock timeout
    # rolls back everything instead of risking a partially applied import.
    db.execute(text("SET LOCAL row_security = off"))
    connection=db.connection()
    locked=set()
    for fk in constraints:
        table=f'{_identifier(fk["schema_name"])}.{_identifier(fk["table_name"])}'
        if table not in locked:
            connection.exec_driver_sql(f"LOCK TABLE {table} IN SHARE ROW EXCLUSIVE MODE")
            locked.add(table)
    blockers=[]
    for fk in constraints:
        table=f'{_identifier(fk["schema_name"])}.{_identifier(fk["table_name"])}'
        if any(op != "=" for op in fk["operators"]):
            fail(f"Référence PostgreSQL spécifique à vérifier : {table} ({fk['conname']}). Import annulé.",409)
        matches=" AND ".join(
            f'b.{_identifier(parent)} OPERATOR({_identifier(schema)}.=) r.{_identifier(child)}'
            for parent,child,schema in zip(fk["parent_columns"],fk["child_columns"],fk["operator_schemas"],strict=True)
        )
        changed=" OR ".join(
            f'b.{_identifier(parent)} IS DISTINCT FROM s.{_identifier(parent)}'
            for parent in fk["parent_columns"]
        )
        count=connection.exec_driver_sql(f"""
            SELECT count(DISTINCT b.id)
            FROM public.base b
            LEFT JOIN base_import_stage s ON s.id=b.id
            JOIN {table} r ON {matches}
            WHERE s.id IS NULL OR ({changed})
        """).scalar_one()
        if count:
            blockers.append(f"{table} ({fk['conname']}) : {count} collaborateur(s)")
    if blockers:
        fail("Import annulé : des collaborateurs à retirer ou des clés à modifier sont encore référencés. "
             "Aucune donnée n’a été supprimée. Tables concernées : " + " ; ".join(blockers),409)


def apply_replacement(db,records,fields,columns,ids,summary,actor):
    from system.models import AuditLog
    # All DDL and DML live in the same transaction as the lock and audit.
    for field in sorted(ALL_FIELDS-set(columns)):
        kind="date" if field in DATE_FIELDS else "text"
        db.execute(text(f'ALTER TABLE public.base ADD COLUMN IF NOT EXISTS "{field}" {kind}'))
    all_fields=sorted(ALL_FIELDS|(set(columns)&LEGACY_FIELDS))
    db.execute(text("CREATE TEMP TABLE base_import_stage (LIKE public.base INCLUDING DEFAULTS) ON COMMIT DROP"))
    names=["id",*all_fields]
    quoted=", ".join(f'"{f}"' for f in names)
    params=", ".join(":"+f for f in names)
    stmt=text(f"INSERT INTO base_import_stage ({quoted}) VALUES ({params})")
    for start in range(0,len(records),500):
        batch=[]
        for record in records[start:start+500]:
            batch.append({"id":uuid.UUID(ids[record["matricule"]]) if record["matricule"] in ids else uuid.uuid4(),
                          **{f:record.get(f) for f in all_fields}})
        db.execute(stmt,batch)
    ensure_references_preserved(db)
    # Keep UUIDs of employees still present; clear every old value absent from Excel.
    db.execute(text("DELETE FROM public.base b WHERE NOT EXISTS (SELECT 1 FROM base_import_stage s WHERE s.id=b.id)"))
    assignments=", ".join(f'"{f}"=s."{f}"' for f in all_fields)
    db.execute(text(f"UPDATE public.base b SET {assignments} FROM base_import_stage s WHERE s.id=b.id"))
    db.execute(text(f"INSERT INTO public.base ({quoted}) SELECT {quoted} FROM base_import_stage s WHERE NOT EXISTS (SELECT 1 FROM public.base b WHERE b.id=s.id)"))
    count=db.execute(text("SELECT count(*) FROM public.base")).scalar_one()
    if count!=len(records): fail("Contrôle du nombre de lignes échoué. Aucune modification conservée.",409)
    # Release staging explicitly, also when the caller owns a surrounding transaction.
    db.execute(text("DROP TABLE pg_temp.base_import_stage"))
    db.add(AuditLog(actor_user_id=int(actor["user_id"]),actor_username=actor["username"],action="update",module="base",entity_type="employee_directory",summary="Remplacement Excel de public.base",after_data={k:summary[k] for k in ("avant","apres","ajouts","conserves","retraits","colonnes_importees")}))
    db.commit()
