"""Allow longer generated annual recap writer portraits."""
from alembic import op
import sqlalchemy as sa

revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None


def upgrade():
    op.alter_column(
        "annual_recap_personas",
        "description",
        existing_type=sa.String(320),
        type_=sa.String(480),
        existing_nullable=False,
    )


def downgrade():
    op.alter_column(
        "annual_recap_personas",
        "description",
        existing_type=sa.String(480),
        type_=sa.String(320),
        existing_nullable=False,
    )
