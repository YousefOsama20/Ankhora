# The checked-in client is ready to serve. Run npm run build in web after edits.
FROM condaforge/miniforge3:latest
WORKDIR /app
COPY requirements.txt environment.yml ./
RUN conda env create --file environment.yml && conda clean --all --yes
ENV PATH="/opt/conda/envs/gem-quest/bin:$PATH" PYTHONDONTWRITEBYTECODE=1
COPY server/ ./server/
COPY web/dist/ ./web/dist/
RUN mkdir -p /app/data && chown -R 10001:10001 /app/data
USER 10001:10001
VOLUME ["/app/data"]
EXPOSE 8787
CMD ["python", "-m", "uvicorn", "server.main:app", "--host", "0.0.0.0", "--port", "8787"]
