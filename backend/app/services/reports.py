import csv
import io
import uuid
from openpyxl import Workbook
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy.orm import Session

from app.models.auction import AuctionResult
from app.models.match import Match, Standing
from app.models.player import Player, PlayerStatistic
from app.models.tournament import Team, TeamSquad, Tournament, TournamentTeam


def _collect_report_data(db: Session, tournament_id: uuid.UUID, report_type: str) -> tuple[str, list[str], list[list[str]]]:
    t = db.query(Tournament).filter(Tournament.id == tournament_id).first()
    t_name = t.name if t else "Football Arena Tournament"

    if report_type == "players":
        rows = db.query(Player).filter(Player.tournament_id == tournament_id).order_by(Player.overall_rating.desc()).all()
        headers = ["Code", "Name", "Pos", "Cat", "OVR", "Base Price", "Status", "Sold Price", "Team"]
        data = [
            [
                p.player_code, p.full_name, p.position, p.category, str(p.overall_rating),
                f"${float(p.base_price):,.0f}", p.availability_status,
                f"${float(p.sold_price):,.0f}" if p.sold_price else "-",
                p.current_team.name if p.current_team else "Pool",
            ]
            for p in rows
        ]
        return f"{t_name} — Player Registration Report", headers, data

    if report_type == "squads":
        rows = (
            db.query(TeamSquad)
            .filter(TeamSquad.tournament_id == tournament_id)
            .all()
        )
        headers = ["Team", "Player", "Pos", "Slot", "OVR", "Purchase Price", "Starter"]
        data = [
            [
                sq.team.name if sq.team else "-",
                sq.player.full_name if sq.player else "-",
                sq.player.position if sq.player else "-",
                sq.assigned_slot or "-",
                str(sq.player.overall_rating) if sq.player else "-",
                f"${float(sq.purchase_price):,.0f}",
                "Yes" if sq.is_starter else "Bench",
            ]
            for sq in rows
        ]
        return f"{t_name} — Team Squads Report", headers, data

    if report_type in {"auction", "auction_spending"}:
        if report_type == "auction_spending":
            tts = db.query(TournamentTeam).filter(TournamentTeam.tournament_id == tournament_id).all()
            headers = ["Team", "Initial Budget", "Total Spent", "Remaining Budget", "Utilization %"]
            data = [
                [
                    tt.team.name if tt.team else "-",
                    f"${float(tt.initial_budget):,.0f}",
                    f"${float(tt.total_spent):,.0f}",
                    f"${float(tt.remaining_budget):,.0f}",
                    f"{(float(tt.total_spent) / float(tt.initial_budget) * 100) if tt.initial_budget else 0:.1f}%",
                ]
                for tt in tts
            ]
            return f"{t_name} — Auction Spending Report", headers, data

        res = db.query(AuctionResult).filter(AuctionResult.tournament_id == tournament_id).order_by(AuctionResult.created_at.desc()).all()
        headers = ["Player", "Position", "Status", "Winning Team", "Final Price"]
        data = [
            [
                r.player.full_name if r.player else "-",
                r.player.position if r.player else "-",
                r.final_status,
                r.winning_team.name if r.winning_team else "-",
                f"${float(r.final_price):,.0f}",
            ]
            for r in res
        ]
        return f"{t_name} — Auction Results Report", headers, data

    if report_type == "matches":
        ms = db.query(Match).filter(Match.tournament_id == tournament_id).order_by(Match.match_date.asc()).all()
        headers = ["#", "Stage", "Date", "Home", "Score", "Away", "Status", "Venue"]
        data = [
            [
                str(m.match_number), m.stage, str(m.match_date),
                m.home_team.name if m.home_team else "TBD",
                f"{m.home_score} - {m.away_score}",
                m.away_team.name if m.away_team else "TBD",
                m.status, m.venue,
            ]
            for m in ms
        ]
        return f"{t_name} — Match Results Report", headers, data

    if report_type == "standings":
        st = db.query(Standing).filter(Standing.tournament_id == tournament_id).order_by(Standing.position.asc()).all()
        headers = ["Pos", "Team", "MP", "W", "D", "L", "GF", "GA", "GD", "PTS", "Form"]
        data = [
            [
                str(s.position), s.team.name if s.team else "-", str(s.played),
                str(s.won), str(s.drawn), str(s.lost), str(s.goals_for),
                str(s.goals_against), str(s.goal_difference), str(s.points), s.form or "-",
            ]
            for s in st
        ]
        return f"{t_name} — League Standings Report", headers, data

    if report_type == "statistics":
        stats = (
            db.query(PlayerStatistic)
            .filter(PlayerStatistic.tournament_id == tournament_id)
            .order_by(PlayerStatistic.goals.desc(), PlayerStatistic.assists.desc())
            .all()
        )
        headers = ["Player", "Pos", "Team", "MP", "Goals", "Assists", "CS", "MOTM", "YC", "RC"]
        data = [
            [
                s.player.full_name if s.player else "-",
                s.player.position if s.player else "-",
                s.player.current_team.name if s.player and s.player.current_team else "-",
                str(s.matches_played), str(s.goals), str(s.assists),
                str(s.clean_sheets), str(s.motm_awards), str(s.yellow_cards), str(s.red_cards),
            ]
            for s in stats
        ]
        return f"{t_name} — Player Statistics Report", headers, data

    # summary
    teams_cnt = db.query(TournamentTeam).filter(TournamentTeam.tournament_id == tournament_id).count()
    players_cnt = db.query(Player).filter(Player.tournament_id == tournament_id).count()
    sold_cnt = db.query(Player).filter(Player.tournament_id == tournament_id, Player.availability_status == "SOLD").count()
    matches_cnt = db.query(Match).filter(Match.tournament_id == tournament_id).count()
    completed_cnt = db.query(Match).filter(Match.tournament_id == tournament_id, Match.status == "COMPLETED").count()
    headers = ["Metric", "Value"]
    data = [
        ["Tournament", t_name],
        ["Format", t.format if t else "-"],
        ["Status", t.status if t else "-"],
        ["Participating Teams", str(teams_cnt)],
        ["Registered Players", str(players_cnt)],
        ["Sold Players", str(sold_cnt)],
        ["Total Matches", str(matches_cnt)],
        ["Completed Matches", str(completed_cnt)],
    ]
    return f"{t_name} — Executive Tournament Summary", headers, data


def export_report_bytes(db: Session, tournament_id: uuid.UUID, report_type: str, fmt: str) -> tuple[bytes, str, str]:
    title, headers, rows = _collect_report_data(db, tournament_id, report_type)
    safe_name = f"football_arena_{report_type}"

    if fmt == "csv":
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow([title])
        writer.writerow(headers)
        writer.writerows(rows)
        return buf.getvalue().encode("utf-8-sig"), "text/csv", f"{safe_name}.csv"

    if fmt == "xlsx":
        wb = Workbook()
        ws = wb.active
        ws.title = report_type[:30]
        ws.append([title])
        ws.append(headers)
        for r in rows:
            ws.append(r)
        out = io.BytesIO()
        wb.save(out)
        return out.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", f"{safe_name}.xlsx"

    # PDF via ReportLab
    out = io.BytesIO()
    doc = SimpleDocTemplate(out, pagesize=landscape(A4), leftMargin=28, rightMargin=28, topMargin=28, bottomMargin=28)
    styles = getSampleStyleSheet()
    elements = [
        Paragraph(f"<b>FOOTBALL ARENA</b> — {title}", styles["Title"]),
        Spacer(1, 12),
    ]
    table_data = [headers] + (rows if rows else [["No records available"] + [""] * (len(headers) - 1)])
    tbl = Table(table_data, repeatRows=1)
    tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f172a")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#10b981")),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8.5),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#334155")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.HexColor("#f8fafc"), colors.HexColor("#e2e8f0")]),
        ("PADDING", (0, 0), (-1, -1), 6),
    ]))
    elements.append(tbl)
    doc.build(elements)
    return out.getvalue(), "application/pdf", f"{safe_name}.pdf"
