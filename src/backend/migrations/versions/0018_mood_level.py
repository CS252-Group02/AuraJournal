"""Add nullable mood_level and source columns to mood_records."""
from alembic import op
import sqlalchemy as sa

revision = "0018"
down_revision = "0017"
branch_labels = depends_on = None


def upgrade():
    op.add_column("mood_records", sa.Column("mood_level", sa.SmallInteger(), nullable=True))
    op.add_column("mood_records", sa.Column("source", sa.Text(), nullable=True))
    op.create_check_constraint(
        "ck_mood_records_level",
        "mood_records",
        "mood_level IS NULL OR (mood_level >= 1 AND mood_level <= 5)",
    )
    op.create_check_constraint(
        "ck_mood_records_source",
        "mood_records",
        "source IS NULL OR source IN ('ai', 'local', 'manual')",
    )


def downgrade():
    op.drop_constraint("ck_mood_records_source", "mood_records", type_="check")
    op.drop_constraint("ck_mood_records_level", "mood_records", type_="check")
    op.drop_column("mood_records", "source")
    op.drop_column("mood_records", "mood_level")
