import mofsift as ms

run = ms.screen(
    {
        "topologies": ["pcu"],
        "nodes": ["N16"],
        "edges": ["E14"],
        "linkers": {"smiles": {"bdc_nh2": "Nc1cc(C(=O)O)ccc1C(=O)O"}},
    },
    workdir="work_built",
)
print(run.table[["name", "formula", "qc_pass"]])
