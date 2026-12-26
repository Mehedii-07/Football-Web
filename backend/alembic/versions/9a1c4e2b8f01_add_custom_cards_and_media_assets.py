"""add_custom_cards_and_media_assets

Revision ID: 9a1c4e2b8f01
Revises: 55b172e94737
Create Date: 2026-12-26 19:30:00.000000
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "9a1c4e2b8f01"
down_revision: Union[str, None] = "55b172e94737"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "media_assets" not in tables:
        op.create_table(
            "media_assets",
            sa.Column("storage_key", sa.String(length=260), nullable=False),
            sa.Column("content_type", sa.String(length=120), nullable=False),
            sa.Column("data", sa.LargeBinary(), nullable=False),
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.PrimaryKeyConstraint("id"),
        )
        with op.batch_alter_table("media_assets", schema=None) as batch_op:
            batch_op.create_index(batch_op.f("ix_media_assets_storage_key"), ["storage_key"], unique=True)

    if "players" in tables:
        cols = {c["name"] for c in inspector.get_columns("players")}
        if "custom_card_url" not in cols:
            with op.batch_alter_table("players", schema=None) as batch_op:
                batch_op.add_column(sa.Column("custom_card_url", sa.String(length=500), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "players" in tables:
        cols = {c["name"] for c in inspector.get_columns("players")}
        if "custom_card_url" in cols:
            with op.batch_alter_table("players", schema=None) as batch_op:
                batch_op.drop_column("custom_card_url")

    if "media_assets" in tables:
        op.drop_table("media_assets")
