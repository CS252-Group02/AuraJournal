"""Store private pixel-art PNG blobs in PostgreSQL when configured."""
from alembic import op
import sqlalchemy as sa

revision = '0015'
down_revision = '0014'
branch_labels = depends_on = None


def upgrade():
    op.create_table(
        'journal_image_blobs',
        sa.Column('storage_key', sa.Text(), nullable=False),
        sa.Column('data', sa.LargeBinary(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.PrimaryKeyConstraint('storage_key'),
    )


def downgrade():
    op.drop_table('journal_image_blobs')
